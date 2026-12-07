import { BiomeId } from './biomes';
import { ElementType } from './typeChart';

export type WeatherId =
  | 'clear'
  | 'rain'
  | 'sun'
  | 'fog'
  | 'sandstorm'
  | 'hail'
  | 'gale';

export interface WeatherDef {
  id: WeatherId;
  name: string;
  emoji: string;
  color: string;
  shortEffect: string;
  description: string;
  hidesTrajectory: boolean; // Fog hides aiming dots except for Ghost worms
  aimJitter: number; // Sandstorm slight aim tremor (rad)
  slipperyFactor: number; // Hail makes ground slippery (higher = more slide)
  windAmplifier: number; // Gale amplifies wind push on projectiles & light worms
  chipDamagePerTurn: number; // Sandstorm chip damage
  chipImmuneType?: ElementType;
  typeDamageMods: Partial<Record<ElementType, number>>;
}

export const WEATHERS: readonly WeatherDef[] = [
  {
    id: 'clear',
    name: 'Despejado',
    emoji: '⛅',
    color: '#38BDF8',
    shortEffect: 'Sin efectos',
    description: 'Cielo estable sin modificadores climáticos.',
    hidesTrajectory: false,
    aimJitter: 0,
    slipperyFactor: 0,
    windAmplifier: 1.0,
    chipDamagePerTurn: 0,
    typeDamageMods: {},
  },
  {
    id: 'rain',
    name: 'Lluvia',
    emoji: '🌧️',
    color: '#3B82F6',
    shortEffect: 'Agua +20% · Fuego -20%',
    description: 'Potencia ataques de Agua (+20%), debilita Fuego (-20%) y apaga incendios.',
    hidesTrajectory: false,
    aimJitter: 0,
    slipperyFactor: 0.12,
    windAmplifier: 1.05,
    chipDamagePerTurn: 0,
    typeDamageMods: { water: 1.2, fire: 0.8 },
  },
  {
    id: 'sun',
    name: 'Día Soleado',
    emoji: '☀️',
    color: '#F97316',
    shortEffect: 'Fuego +20% · Agua -20% · Planta +3 HP',
    description: 'Potencia Fuego (+20%), debilita Agua (-20%) y cura +3 HP a los Planta.',
    hidesTrajectory: false,
    aimJitter: 0,
    slipperyFactor: 0,
    windAmplifier: 0.95,
    chipDamagePerTurn: 0,
    typeDamageMods: { fire: 1.2, water: 0.8, grass: 1.1 },
  },
  {
    id: 'fog',
    name: 'Niebla Densa',
    emoji: '🌫️',
    color: '#A78BFA',
    shortEffect: 'Sin guía de tiro (Fantasma inmune)',
    description: 'Oculta la línea de trayectoria al apuntar. Los tipo Fantasma la ignoran y ganan +10% daño.',
    hidesTrajectory: true,
    aimJitter: 0,
    slipperyFactor: 0,
    windAmplifier: 0.85,
    chipDamagePerTurn: 0,
    typeDamageMods: { ghost: 1.1 },
  },
  {
    id: 'sandstorm',
    name: 'Tormenta de Arena',
    emoji: '🌪️',
    color: '#D97706',
    shortEffect: '-4 HP/turno (Roca inmune) · Mira tiembla',
    description: 'Quita 4 HP por turno a todos menos tipo Roca y provoca un ligero temblor al apuntar.',
    hidesTrajectory: false,
    aimJitter: 0.045,
    slipperyFactor: 0,
    windAmplifier: 1.25,
    chipDamagePerTurn: 4,
    chipImmuneType: 'rock',
    typeDamageMods: { rock: 1.15 },
  },
  {
    id: 'hail',
    name: 'Granizo',
    emoji: '❄️',
    color: '#67E8F9',
    shortEffect: 'Suelo resbaladizo · Congela charcos',
    description: 'Congela charcos en hielo resbaladizo; los worms ligeros patinan mucho más.',
    hidesTrajectory: false,
    aimJitter: 0,
    slipperyFactor: 0.72,
    windAmplifier: 1.1,
    chipDamagePerTurn: 0,
    typeDamageMods: { water: 1.08 },
  },
  {
    id: 'gale',
    name: 'Vendaval',
    emoji: '💨',
    color: '#2DD4BF',
    shortEffect: 'Viento ×1.5 · Arrastra ligeros',
    description: 'Ráfagas extremas desvían más los proyectiles y empujan en el aire a los worms ligeros.',
    hidesTrajectory: false,
    aimJitter: 0.015,
    slipperyFactor: 0,
    windAmplifier: 1.5,
    chipDamagePerTurn: 0,
    typeDamageMods: { electric: 1.1, dragon: 1.1 },
  },
];

export const WEATHER_MAP: Record<WeatherId, WeatherDef> = Object.fromEntries(
  WEATHERS.map((w) => [w.id, w]),
) as Record<WeatherId, WeatherDef>;

export function getWeatherById(id?: WeatherId): WeatherDef {
  if (!id || !(id in WEATHER_MAP)) return WEATHER_MAP.clear;
  return WEATHER_MAP[id];
}

/**
 * Weighted natural weather pool per biome so forecast feels thematic and readable.
 */
export const BIOME_WEATHER_POOL: Record<BiomeId, readonly WeatherId[]> = {
  kanto_meadow: ['clear', 'sun', 'rain', 'gale', 'clear'],
  cinnabar_volcano: ['sun', 'sandstorm', 'gale', 'clear', 'sun'],
  seafoam_islands: ['hail', 'rain', 'fog', 'gale', 'hail'],
  lavender_tower: ['fog', 'gale', 'rain', 'fog', 'clear'],
  viridian_ruins: ['rain', 'fog', 'sun', 'clear', 'gale'],
  cerulean_caverns: ['rain', 'hail', 'fog', 'clear', 'rain'],
};
