import { ElementType } from './typeChart';

export type WeaponId =
  | 'flamethrower'
  | 'hydro_pump'
  | 'seed_bomb'
  | 'sludge_bomb'
  | 'shadow_ball'
  | 'draco_meteor'
  | 'thunder'
  | 'rolling_voltorb'
  | 'iron_tail'
  | 'dig'
  | 'vine_whip'
  | 'teleport'
  | 'rain_dance'
  | 'sunny_day'
  | 'rock_girder'
  | 'protect'
  | 'heal_pulse'
  | 'hyper_beam'
  | 'super_pokeball';

export type WeaponCategory =
  | 'projectile'
  | 'grenade'
  | 'special'
  | 'melee'
  | 'utility'
  | 'super';

export type StatusEffectType = 'burn' | 'poison' | 'paralyze';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  type: ElementType;
  category: WeaponCategory;
  categoryLabel: string;
  description: string;
  initialAmmo: number; // Infinity for unlimited
  unlockTurn: number;
  baseDamage: number;
  blastRadius: number;
  knockback: number;
  affectedByWind: number; // 0 to 1
  endsTurn: boolean;
  chargeable: boolean;
  noRetreat?: boolean;
  destroysTerrain: boolean;
  isMelee?: boolean;
  isSpecialOrAir?: boolean; // Benefits from Mewtworm's Presión (+15% blastRadius)
  requiresTargetClick?: boolean;
  configurableFuse?: boolean;
  defaultFuse?: number;
  restitution?: number;
  sticky?: boolean;
  gravityScale?: number;
  piercePx?: number;
  clusterCount?: number;
  clusterDamage?: number;
  clusterRadius?: number;
  strikeCount?: number;
  maxSpeed?: number;
  minSpeed?: number;
  ropeMaxLength?: number;
  digDuration?: number;
  beamChargeTime?: number;
  beamWidth?: number;
  beamLength?: number;
  holyDelay?: number;
  statusEffect?: {
    type: StatusEffectType;
    chance: number; // 0..1
  };
  iconGlyph: string;
}

export const WEAPONS: readonly WeaponDef[] = [
  {
    id: 'flamethrower',
    name: 'Lanzallamas',
    type: 'fire',
    category: 'projectile',
    categoryLabel: 'Proyectil',
    description: 'Bazooka ígneo clásico con viento. 20% de Quemadura y 100% de oler a barbacoa ilegal.',
    initialAmmo: Infinity,
    unlockTurn: 1,
    baseDamage: 30,
    blastRadius: 42,
    knockback: 1.0,
    affectedByWind: 1.0,
    endsTurn: true,
    chargeable: true,
    destroysTerrain: true,
    minSpeed: 220,
    maxSpeed: 880,
    statusEffect: { type: 'burn', chance: 0.2 },
    iconGlyph: 'flame',
  },
  {
    id: 'hydro_pump',
    name: 'Hidrobomba',
    type: 'water',
    category: 'projectile',
    categoryLabel: 'Proyectil',
    description: 'Manguerazo antidisturbios con knockback brutal (1.75x). Ideal para mandar pringados al agua.',
    initialAmmo: 5,
    unlockTurn: 1,
    baseDamage: 36,
    blastRadius: 44,
    knockback: 1.75,
    affectedByWind: 0.2,
    endsTurn: true,
    chargeable: true,
    destroysTerrain: true,
    minSpeed: 320,
    maxSpeed: 1050,
    iconGlyph: 'droplets',
  },
  {
    id: 'seed_bomb',
    name: 'Bomba Germen',
    type: 'grass',
    category: 'grenade',
    categoryLabel: 'Granada',
    description: 'Granada vegana de Granja Tegridad sin viento. Mecha 1-5s con teclas 1-5.',
    initialAmmo: Infinity,
    unlockTurn: 1,
    baseDamage: 32,
    blastRadius: 44,
    knockback: 1.0,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: true,
    destroysTerrain: true,
    configurableFuse: true,
    defaultFuse: 3,
    restitution: 0.55,
    minSpeed: 180,
    maxSpeed: 780,
    iconGlyph: 'sprout',
  },
  {
    id: 'sludge_bomb',
    name: 'Bomba Lodo',
    type: 'grass',
    category: 'grenade',
    categoryLabel: 'Granada',
    description: 'Moco radiactivo pegajoso que deja una gran zona tóxica y envenena (100%). Qué asco, m\'kay.',
    initialAmmo: 4,
    unlockTurn: 1,
    baseDamage: 34,
    blastRadius: 50,
    knockback: 0.9,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: true,
    destroysTerrain: true,
    sticky: true,
    defaultFuse: 1.8,
    minSpeed: 180,
    maxSpeed: 760,
    statusEffect: { type: 'poison', chance: 1.0 },
    iconGlyph: 'biohazard',
  },
  {
    id: 'shadow_ball',
    name: 'Bola Sombra',
    type: 'ghost',
    category: 'special',
    categoryLabel: 'Especial',
    description: 'Vuela casi recta, ignora el viento y atraviesa 54px de terreno sólido como tu ex tus límites.',
    initialAmmo: 4,
    unlockTurn: 1,
    baseDamage: 42,
    blastRadius: 46,
    knockback: 1.05,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: true,
    destroysTerrain: true,
    isSpecialOrAir: true,
    gravityScale: 0.2,
    piercePx: 54,
    minSpeed: 340,
    maxSpeed: 900,
    iconGlyph: 'ghost',
  },
  {
    id: 'draco_meteor',
    name: 'Cometa Draco',
    type: 'dragon',
    category: 'grenade',
    categoryLabel: 'Racimo',
    description: 'Granada de 3s que vomita 5 meteoritos explosivos. Cero sutileza, máximo caos.',
    initialAmmo: 2,
    unlockTurn: 1,
    baseDamage: 28,
    blastRadius: 38,
    knockback: 0.95,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: true,
    destroysTerrain: true,
    defaultFuse: 3,
    restitution: 0.48,
    clusterCount: 5,
    clusterDamage: 16,
    clusterRadius: 26,
    minSpeed: 180,
    maxSpeed: 760,
    iconGlyph: 'sparkles',
  },
  {
    id: 'thunder',
    name: 'Trueno',
    type: 'electric',
    category: 'special',
    categoryLabel: 'Ataque Aéreo',
    description: 'Haz clic en el mapa para invocar 4 rayos divinos (60% Parálisis). ¡Respetad el clima!',
    initialAmmo: 2,
    unlockTurn: 2,
    baseDamage: 22,
    blastRadius: 32,
    knockback: 0.95,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    destroysTerrain: true,
    isSpecialOrAir: true,
    requiresTargetClick: true,
    strikeCount: 4,
    statusEffect: { type: 'paralyze', chance: 0.6 },
    iconGlyph: 'zap',
  },
  {
    id: 'rolling_voltorb',
    name: 'Voltorb Rodante',
    type: 'electric',
    category: 'special',
    categoryLabel: 'Andante',
    description: 'Bola suicida con problemas de ira: rueda 6s. Espacio para Autodestrucción anticipada.',
    initialAmmo: 2,
    unlockTurn: 2,
    baseDamage: 52,
    blastRadius: 68,
    knockback: 1.5,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    destroysTerrain: true,
    defaultFuse: 6.0,
    iconGlyph: 'circle-dot',
  },
  {
    id: 'iron_tail',
    name: 'Cola Férrea',
    type: 'fighting',
    category: 'melee',
    categoryLabel: 'Cuerpo a Cuerpo',
    description: 'Batazo sin contemplaciones en toda la boca (knockback 2.2x). Terapia de choque gratuita.',
    initialAmmo: Infinity,
    unlockTurn: 1,
    baseDamage: 28,
    blastRadius: 42,
    knockback: 2.2,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    destroysTerrain: false,
    isMelee: true,
    iconGlyph: 'swords',
  },
  {
    id: 'dig',
    name: 'Excavar',
    type: 'rock',
    category: 'utility',
    categoryLabel: 'Herramienta',
    description: 'Taladra un túnel de 44px durante 2.2s (Espacio para parar). Como esconderte de tus deudas.',
    initialAmmo: 4,
    unlockTurn: 1,
    baseDamage: 18,
    blastRadius: 22,
    knockback: 1.15,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    destroysTerrain: true,
    isMelee: true,
    digDuration: 2.2,
    iconGlyph: 'pickaxe',
  },
  {
    id: 'vine_whip',
    name: 'Látigo Cepa',
    type: 'grass',
    category: 'utility',
    categoryLabel: 'Movilidad',
    description: 'Cuerda ninja (340px). Balancéate con A/D, ajusta con W/S y salta con Espacio. Cero límites.',
    initialAmmo: 4,
    unlockTurn: 1,
    baseDamage: 0,
    blastRadius: 0,
    knockback: 0,
    affectedByWind: 0,
    endsTurn: false,
    chargeable: false,
    destroysTerrain: false,
    ropeMaxLength: 340,
    iconGlyph: 'anchor',
  },
  {
    id: 'teleport',
    name: 'Teletransporte',
    type: 'psychic',
    category: 'utility',
    categoryLabel: 'Utilidad',
    description: 'Haz clic donde quieras para escaquearte como un cobarde profesional. Sin retirada.',
    initialAmmo: 2,
    unlockTurn: 1,
    baseDamage: 0,
    blastRadius: 0,
    knockback: 0,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    noRetreat: true,
    destroysTerrain: false,
    requiresTargetClick: true,
    iconGlyph: 'orbit',
  },
  {
    id: 'rain_dance',
    name: 'Danza Lluvia',
    type: 'water',
    category: 'utility',
    categoryLabel: 'Clima',
    description: 'Cambia el clima a Lluvia por 4 turnos: Agua +20%, Fuego -20% y apaga incendios.',
    initialAmmo: 2,
    unlockTurn: 1,
    baseDamage: 0,
    blastRadius: 0,
    knockback: 0,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    noRetreat: true,
    destroysTerrain: false,
    iconGlyph: 'droplets',
  },
  {
    id: 'sunny_day',
    name: 'Día Soleado',
    type: 'fire',
    category: 'utility',
    categoryLabel: 'Clima',
    description: 'Cambia el clima a Sol por 4 turnos: Fuego +20%, Agua -20% y regenera a los Planta.',
    initialAmmo: 2,
    unlockTurn: 1,
    baseDamage: 0,
    blastRadius: 0,
    knockback: 0,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    noRetreat: true,
    destroysTerrain: false,
    iconGlyph: 'sun',
  },
  {
    id: 'rock_girder',
    name: 'Viga Roca',
    type: 'rock',
    category: 'utility',
    categoryLabel: 'Construcción',
    description: 'Haz clic en el mapa para colocar una viga blindada de roca (cubre ataques o crea puentes). Pulsa [ / ] (o , / .) para inclinar.',
    initialAmmo: 3,
    unlockTurn: 1,
    baseDamage: 0,
    blastRadius: 0,
    knockback: 0,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    noRetreat: false,
    destroysTerrain: false,
    requiresTargetClick: true,
    iconGlyph: 'shield',
  },
  {
    id: 'protect',
    name: 'Protección',
    type: 'psychic',
    category: 'utility',
    categoryLabel: 'Utilidad',
    description: 'Crea un escudo de energía alrededor de tu Poké-Worm que bloquea completamente el próximo golpe.',
    initialAmmo: 2,
    unlockTurn: 1,
    baseDamage: 0,
    blastRadius: 0,
    knockback: 0,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    noRetreat: false,
    destroysTerrain: false,
    iconGlyph: 'shield',
  },
  {
    id: 'heal_pulse',
    name: 'Pulso Cura',
    type: 'grass',
    category: 'utility',
    categoryLabel: 'Utilidad',
    description: 'Cura +25 HP al gusano activo y a aliados cercanos (170px), eliminando Quemadura y Veneno.',
    initialAmmo: 2,
    unlockTurn: 1,
    baseDamage: 0,
    blastRadius: 170,
    knockback: 0,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    noRetreat: false,
    destroysTerrain: false,
    iconGlyph: 'sparkles',
  },
  {
    id: 'hyper_beam',
    name: 'Hiperrayo',
    type: 'normal',
    category: 'super',
    categoryLabel: 'Súper Arma',
    description: 'Carga 0.8s y desintegra un túnel de 450px con explosión final. Que Dios te pille confesado.',
    initialAmmo: 1,
    unlockTurn: 3,
    baseDamage: 58,
    blastRadius: 65,
    knockback: 1.65,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: false,
    noRetreat: true,
    destroysTerrain: true,
    isSpecialOrAir: true,
    beamChargeTime: 0.8,
    beamWidth: 34,
    beamLength: 450,
    iconGlyph: 'sun',
  },
  {
    id: 'super_pokeball',
    name: 'Súper Pokéball',
    type: 'psychic',
    category: 'super',
    categoryLabel: 'Súper Arma',
    description: 'Granada sagrada: frena, suena un coro celestial 1.2s y borra un radio de 95px del mapa.',
    initialAmmo: 1,
    unlockTurn: 3,
    baseDamage: 68,
    blastRadius: 95,
    knockback: 1.9,
    affectedByWind: 0,
    endsTurn: true,
    chargeable: true,
    destroysTerrain: true,
    isSpecialOrAir: true,
    restitution: 0.25,
    holyDelay: 1.2,
    minSpeed: 160,
    maxSpeed: 680,
    iconGlyph: 'disc',
  },
];

export const WEAPON_MAP: Record<WeaponId, WeaponDef> = Object.fromEntries(
  WEAPONS.map((w) => [w.id, w]),
) as Record<WeaponId, WeaponDef>;

/**
 * Weapon order behind the 1-9 quick-select keys: the player's favorites first, then the rest
 * of the arsenal in its standard order.
 */
export function quickSlotOrder(favorites: readonly WeaponId[]): WeaponId[] {
  return [...favorites, ...WEAPONS.map((w) => w.id).filter((id) => !favorites.includes(id))];
}

/** 1-based quick-select key for a weapon (null when it falls outside keys 1-9). */
export function quickSlotKey(weaponId: WeaponId, favorites: readonly WeaponId[]): number | null {
  const idx = quickSlotOrder(favorites).indexOf(weaponId);
  return idx >= 0 && idx < 9 ? idx + 1 : null;
}

export function getWeaponById(id: WeaponId): WeaponDef {
  return WEAPON_MAP[id];
}

export function createInitialAmmo(): Record<WeaponId, number> {
  const ammo = {} as Record<WeaponId, number>;
  for (const w of WEAPONS) {
    ammo[w.id] = w.initialAmmo;
  }
  return ammo;
}

export const CRATE_REWARD_WEAPONS: readonly WeaponId[] = [
  'hydro_pump',
  'sludge_bomb',
  'shadow_ball',
  'draco_meteor',
  'thunder',
  'rolling_voltorb',
  'dig',
  'vine_whip',
  'teleport',
  'rock_girder',
  'protect',
  'heal_pulse',
  'hyper_beam',
  'super_pokeball',
];

export const RARE_CRATE_WEAPONS: readonly WeaponId[] = [
  'super_pokeball',
  'hyper_beam',
  'draco_meteor',
  'thunder',
];
