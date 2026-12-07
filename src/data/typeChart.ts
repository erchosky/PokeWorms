export type ElementType =
  | 'fire'
  | 'water'
  | 'grass'
  | 'electric'
  | 'ghost'
  | 'normal'
  | 'fighting'
  | 'psychic'
  | 'rock'
  | 'dragon';

export const ALL_TYPES: readonly ElementType[] = [
  'fire',
  'water',
  'grass',
  'electric',
  'ghost',
  'normal',
  'fighting',
  'psychic',
  'rock',
  'dragon',
] as const;

export interface TypeMeta {
  id: ElementType;
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
  borderColor: string;
  textColor: string;
}

export const TYPE_META: Record<ElementType, TypeMeta> = {
  fire: {
    id: 'fire',
    label: 'Fuego',
    shortLabel: 'FUE',
    color: '#F97316',
    bgClass: 'bg-orange-500',
    borderColor: '#C2410C',
    textColor: '#FFF7ED',
  },
  water: {
    id: 'water',
    label: 'Agua',
    shortLabel: 'AGU',
    color: '#3B82F6',
    bgClass: 'bg-blue-500',
    borderColor: '#1D4ED8',
    textColor: '#EFF6FF',
  },
  grass: {
    id: 'grass',
    label: 'Planta',
    shortLabel: 'PLA',
    color: '#22C55E',
    bgClass: 'bg-green-500',
    borderColor: '#15803D',
    textColor: '#F0FDF4',
  },
  electric: {
    id: 'electric',
    label: 'Eléctrico',
    shortLabel: 'ELÉ',
    color: '#EAB308',
    bgClass: 'bg-yellow-400',
    borderColor: '#A16207',
    textColor: '#1E1B18',
  },
  ghost: {
    id: 'ghost',
    label: 'Fantasma',
    shortLabel: 'FAN',
    color: '#8B5CF6',
    bgClass: 'bg-violet-600',
    borderColor: '#5B21B6',
    textColor: '#F5F3FF',
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    shortLabel: 'NOR',
    color: '#94A3B8',
    bgClass: 'bg-slate-400',
    borderColor: '#475569',
    textColor: '#0F172A',
  },
  fighting: {
    id: 'fighting',
    label: 'Lucha',
    shortLabel: 'LUC',
    color: '#DC2626',
    bgClass: 'bg-red-600',
    borderColor: '#991B1B',
    textColor: '#FEF2F2',
  },
  psychic: {
    id: 'psychic',
    label: 'Psíquico',
    shortLabel: 'PSÍ',
    color: '#EC4899',
    bgClass: 'bg-pink-500',
    borderColor: '#BE185D',
    textColor: '#FDF2F8',
  },
  rock: {
    id: 'rock',
    label: 'Roca',
    shortLabel: 'ROC',
    color: '#B45309',
    bgClass: 'bg-amber-700',
    borderColor: '#78350F',
    textColor: '#FFFBEB',
  },
  dragon: {
    id: 'dragon',
    label: 'Dragón',
    shortLabel: 'DRA',
    color: '#6366F1',
    bgClass: 'bg-indigo-500',
    borderColor: '#3730A3',
    textColor: '#EEF2FF',
  },
};

export const SUPER_EFFECTIVE = 1.75;
export const NOT_VERY_EFFECTIVE = 0.6;
export const REDUCED_IMMUNITY = 0.35;
export const NEUTRAL = 1.0;

/**
 * 10x10 elemental effectiveness matrix: TYPE_CHART[attackType][defenderType]
 */
export const TYPE_CHART: Record<ElementType, Record<ElementType, number>> = {
  fire: {
    fire: NOT_VERY_EFFECTIVE,
    water: NOT_VERY_EFFECTIVE,
    grass: SUPER_EFFECTIVE,
    electric: NEUTRAL,
    ghost: NEUTRAL,
    normal: NEUTRAL,
    fighting: NEUTRAL,
    psychic: NEUTRAL,
    rock: NOT_VERY_EFFECTIVE,
    dragon: NOT_VERY_EFFECTIVE,
  },
  water: {
    fire: SUPER_EFFECTIVE,
    water: NOT_VERY_EFFECTIVE,
    grass: NOT_VERY_EFFECTIVE,
    electric: NEUTRAL,
    ghost: NEUTRAL,
    normal: NEUTRAL,
    fighting: NEUTRAL,
    psychic: NEUTRAL,
    rock: SUPER_EFFECTIVE,
    dragon: NOT_VERY_EFFECTIVE,
  },
  grass: {
    fire: NOT_VERY_EFFECTIVE,
    water: SUPER_EFFECTIVE,
    grass: NOT_VERY_EFFECTIVE,
    electric: NEUTRAL,
    ghost: NEUTRAL,
    normal: NEUTRAL,
    fighting: NEUTRAL,
    psychic: NEUTRAL,
    rock: SUPER_EFFECTIVE,
    dragon: NOT_VERY_EFFECTIVE,
  },
  electric: {
    fire: NEUTRAL,
    water: SUPER_EFFECTIVE,
    grass: NOT_VERY_EFFECTIVE,
    electric: NOT_VERY_EFFECTIVE,
    ghost: NEUTRAL,
    normal: NEUTRAL,
    fighting: NEUTRAL,
    psychic: NEUTRAL,
    rock: REDUCED_IMMUNITY,
    dragon: NOT_VERY_EFFECTIVE,
  },
  ghost: {
    fire: NEUTRAL,
    water: NEUTRAL,
    grass: NEUTRAL,
    electric: NEUTRAL,
    ghost: SUPER_EFFECTIVE,
    normal: REDUCED_IMMUNITY,
    fighting: NEUTRAL,
    psychic: SUPER_EFFECTIVE,
    rock: NEUTRAL,
    dragon: NEUTRAL,
  },
  normal: {
    fire: NEUTRAL,
    water: NEUTRAL,
    grass: NEUTRAL,
    electric: NEUTRAL,
    ghost: REDUCED_IMMUNITY,
    normal: NEUTRAL,
    fighting: NEUTRAL,
    psychic: NEUTRAL,
    rock: NOT_VERY_EFFECTIVE,
    dragon: NEUTRAL,
  },
  fighting: {
    fire: NEUTRAL,
    water: NEUTRAL,
    grass: NEUTRAL,
    electric: NEUTRAL,
    ghost: REDUCED_IMMUNITY,
    normal: SUPER_EFFECTIVE,
    fighting: NEUTRAL,
    psychic: NOT_VERY_EFFECTIVE,
    rock: SUPER_EFFECTIVE,
    dragon: NEUTRAL,
  },
  psychic: {
    fire: NEUTRAL,
    water: NEUTRAL,
    grass: NEUTRAL,
    electric: NEUTRAL,
    ghost: NEUTRAL,
    normal: NEUTRAL,
    fighting: SUPER_EFFECTIVE,
    psychic: NOT_VERY_EFFECTIVE,
    rock: NEUTRAL,
    dragon: NEUTRAL,
  },
  rock: {
    fire: SUPER_EFFECTIVE,
    water: NEUTRAL,
    grass: NEUTRAL,
    electric: NEUTRAL,
    ghost: NEUTRAL,
    normal: NEUTRAL,
    fighting: NOT_VERY_EFFECTIVE,
    psychic: NEUTRAL,
    rock: NEUTRAL,
    dragon: NEUTRAL,
  },
  dragon: {
    fire: NEUTRAL,
    water: NEUTRAL,
    grass: NEUTRAL,
    electric: NEUTRAL,
    ghost: NEUTRAL,
    normal: NEUTRAL,
    fighting: NEUTRAL,
    psychic: NEUTRAL,
    rock: NEUTRAL,
    dragon: SUPER_EFFECTIVE,
  },
};

export interface EffectivenessInfo {
  multiplier: number;
  knockbackMod: number;
  category: 'super' | 'neutral' | 'weak' | 'immune';
  label: string | null;
}

export function getTypeEffectiveness(
  attackType: ElementType,
  defenderType: ElementType,
): EffectivenessInfo {
  const multiplier = TYPE_CHART[attackType][defenderType];
  if (multiplier >= SUPER_EFFECTIVE) {
    return {
      multiplier,
      knockbackMod: 1.35,
      category: 'super',
      label: '¡SÚPER EFICAZ!',
    };
  }
  if (multiplier <= REDUCED_IMMUNITY) {
    return {
      multiplier,
      knockbackMod: 0.5,
      category: 'immune',
      label: 'Casi inmune...',
    };
  }
  if (multiplier < NEUTRAL) {
    return {
      multiplier,
      knockbackMod: 0.8,
      category: 'weak',
      label: 'Poco eficaz...',
    };
  }
  return {
    multiplier: NEUTRAL,
    knockbackMod: 1.0,
    category: 'neutral',
    label: null,
  };
}
