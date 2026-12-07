export type HeldItemId =
  | 'none'
  | 'focus_sash'
  | 'leftovers'
  | 'heavy_boots'
  | 'air_balloon';

export interface HeldItemDef {
  id: HeldItemId;
  name: string;
  shortName: string;
  emoji: string;
  color: string;
  description: string;
  weightBonus: number;
  knockbackMod: number;
  jumpMod: number;
  windResistMod: number;
  turnHeal: number;
}

export const HELD_ITEMS: readonly HeldItemDef[] = [
  {
    id: 'none',
    name: 'Sin objeto',
    shortName: 'Ninguno',
    emoji: '—',
    color: '#64748B',
    description: 'Sin objeto equipado.',
    weightBonus: 0,
    knockbackMod: 1.0,
    jumpMod: 1.0,
    windResistMod: 1.0,
    turnHeal: 0,
  },
  {
    id: 'focus_sash',
    name: 'Banda Focus',
    shortName: 'Focus',
    emoji: '🎗️',
    color: '#EF4444',
    description: 'Aguanta un golpe mortal con 1 HP (1 uso; no protege contra ahogarse).',
    weightBonus: 0,
    knockbackMod: 1.0,
    jumpMod: 1.0,
    windResistMod: 1.0,
    turnHeal: 0,
  },
  {
    id: 'leftovers',
    name: 'Restos',
    shortName: 'Restos',
    emoji: '🍎',
    color: '#22C55E',
    description: 'Recupera +5 HP al inicio de cada turno propio.',
    weightBonus: 0,
    knockbackMod: 1.0,
    jumpMod: 1.0,
    windResistMod: 1.0,
    turnHeal: 5,
  },
  {
    id: 'heavy_boots',
    name: 'Botas Pesadas',
    shortName: 'Botas',
    emoji: '🥾',
    color: '#D97706',
    description: '+35% peso: -28% knockback y -30% arrastre del viento, pero -15% salto.',
    weightBonus: 0.35,
    knockbackMod: 0.72,
    jumpMod: 0.85,
    windResistMod: 0.7,
    turnHeal: 0,
  },
  {
    id: 'air_balloon',
    name: 'Globo',
    shortName: 'Globo',
    emoji: '🎈',
    color: '#EC4899',
    description: 'Flota y rebota hacia arriba la primera vez que caes al agua/lava (1 uso).',
    weightBonus: -0.05,
    knockbackMod: 1.04,
    jumpMod: 1.05,
    windResistMod: 1.08,
    turnHeal: 0,
  },
];

export const HELD_ITEM_MAP: Record<HeldItemId, HeldItemDef> = Object.fromEntries(
  HELD_ITEMS.map((item) => [item.id, item]),
) as Record<HeldItemId, HeldItemDef>;

export function getHeldItemById(id?: HeldItemId): HeldItemDef {
  if (!id || !(id in HELD_ITEM_MAP)) return HELD_ITEM_MAP.none;
  return HELD_ITEM_MAP[id];
}
