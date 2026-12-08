import { MatchSchemeId } from '../engine/types';
import { WeaponId } from './weapons';

export interface SchemeDef {
  id: MatchSchemeId;
  name: string;
  badge: string;
  description: string;
  turnTime: number;
  suddenDeathTurn: number;
  crateFrequency: number;
  startingHpOverride?: number;
  unlockAllTurn1?: boolean;
  disableRng?: boolean;
  normalizeStats?: boolean;
  ammoOverrides?: Partial<Record<WeaponId, number>>;
}

export interface CustomSchemeRecord extends Omit<SchemeDef, 'id'> {
  id: string;
  createdAt: number;
}

const CUSTOM_SCHEMES_KEY = 'pokeworms_custom_schemes_v1';

export const MATCH_SCHEMES: readonly SchemeDef[] = [
  {
    id: 'classic',
    name: 'Clásico',
    badge: 'Equilibrado',
    description: 'Reglas oficiales de PokéWorms: 35s, Muerte Súbita en R12 y arsenal táctico estándar.',
    turnTime: 35,
    suddenDeathTurn: 12,
    crateFrequency: 2,
  },
  {
    id: 'competitive',
    name: 'Competitivo Sin RNG',
    badge: 'Esports',
    description: 'Cero azar: sin quemaduras aleatorias, sin eventos legendarios ni clima variable y stats normalizados.',
    turnTime: 30,
    suddenDeathTurn: 10,
    crateFrequency: 0,
    disableRng: true,
    normalizeStats: true,
    ammoOverrides: {
      rock_girder: 3,
      shadow_ball: 4,
      sludge_bomb: 3,
    },
  },
  {
    id: 'roper',
    name: 'Látigo Loco',
    badge: 'Roper',
    description: 'Látigo Cepa infinito, cajas cada ronda y 45s para acrobacias y combos locos.',
    turnTime: 45,
    suddenDeathTurn: 12,
    crateFrequency: 1,
    ammoOverrides: {
      vine_whip: Infinity,
      seed_bomb: Infinity,
      rolling_voltorb: 5,
      teleport: 4,
      rock_girder: 5,
    },
  },
  {
    id: 'chaos_1hp',
    name: '1 HP Caos',
    badge: 'Letal',
    description: '¡Todos empiezan con 1 HP! Cada rasguño, caída o autodetone en cadena es KO inmediato.',
    turnTime: 20,
    suddenDeathTurn: 8,
    crateFrequency: 1,
    startingHpOverride: 1,
    ammoOverrides: {
      hydro_pump: 8,
      draco_meteor: 4,
      thunder: 4,
    },
  },
  {
    id: 'super_rain',
    name: 'Lluvia Súper',
    badge: 'Caos Total',
    description: 'Súper Armas desbloqueadas desde Turno 1 con munición disparada y cajas cada ronda.',
    turnTime: 35,
    suddenDeathTurn: 8,
    crateFrequency: 1,
    unlockAllTurn1: true,
    ammoOverrides: {
      hyper_beam: 3,
      super_pokeball: 3,
      draco_meteor: 5,
      thunder: 5,
      rolling_voltorb: 4,
    },
  },
];

export const SCHEME_MAP: Record<string, SchemeDef> = Object.fromEntries(
  MATCH_SCHEMES.map((s) => [s.id, s]),
);

export function getSchemeById(id?: MatchSchemeId): SchemeDef {
  // Own keys only: `in` also matched inherited names like 'toString' / '__proto__' sent by clients.
  // (hasOwnProperty.call instead of Object.hasOwn: the client build still targets iOS 15.0–15.3.)
  if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(SCHEME_MAP, id)) return SCHEME_MAP[id];
  return SCHEME_MAP.classic;
}

export function loadCustomSchemes(): CustomSchemeRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_SCHEMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomSchemeRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomScheme(scheme: Omit<CustomSchemeRecord, 'id' | 'createdAt'> & { id?: string }): CustomSchemeRecord[] {
  const existing = loadCustomSchemes();
  const id = scheme.id || `custom_${Date.now()}`;
  const next: CustomSchemeRecord = {
    ...scheme,
    id,
    createdAt: Date.now(),
  };
  const updated = [next, ...existing.filter((s) => s.id !== id)].slice(0, 10);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_SCHEMES_KEY, JSON.stringify(updated));
    }
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function deleteCustomScheme(id: string): CustomSchemeRecord[] {
  const updated = loadCustomSchemes().filter((s) => s.id !== id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_SCHEMES_KEY, JSON.stringify(updated));
    }
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}
