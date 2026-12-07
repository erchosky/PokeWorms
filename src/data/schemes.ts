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
  ammoOverrides?: Partial<Record<WeaponId, number>>;
}

export const MATCH_SCHEMES: readonly SchemeDef[] = [
  {
    id: 'classic',
    name: 'Clásico WA',
    badge: 'Equilibrado',
    description: 'Reglas oficiales de PokéWorms: 35s, Muerte Súbita en R12 y arsenal táctico estándar.',
    turnTime: 35,
    suddenDeathTurn: 12,
    crateFrequency: 2,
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
    badge: 'Armageddon',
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

export const SCHEME_MAP: Record<MatchSchemeId, SchemeDef> = Object.fromEntries(
  MATCH_SCHEMES.map((s) => [s.id, s]),
) as Record<MatchSchemeId, SchemeDef>;

export function getSchemeById(id?: MatchSchemeId): SchemeDef {
  return (id && SCHEME_MAP[id]) || SCHEME_MAP.classic;
}
