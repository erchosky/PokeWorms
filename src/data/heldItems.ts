export type HeldItemId =
  | 'none'
  | 'focus_sash'
  | 'leftovers'
  | 'heavy_boots'
  | 'air_balloon'
  | 'life_orb'
  | 'assault_vest'
  | 'choice_scarf'
  | 'rocky_helmet';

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
  damageDealtMod?: number;
  damageTakenMod?: number;
  recoilDamage?: number;
  maxHpBonus?: number;
  speedMod?: number;
  staminaMod?: number;
  reflectRatio?: number;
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
    emoji: 'F',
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
    emoji: 'R',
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
    emoji: 'B',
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
    emoji: 'G',
    color: '#EC4899',
    description: 'Flota y rebota hacia arriba la primera vez que caes al agua/lava (1 uso).',
    weightBonus: -0.05,
    knockbackMod: 1.04,
    jumpMod: 1.05,
    windResistMod: 1.08,
    turnHeal: 0,
  },
  {
    id: 'life_orb',
    name: 'Vidasfera',
    shortName: 'Vidasfera',
    emoji: 'V',
    color: '#E11D48',
    description: '+25% daño en todos tus ataques, pero pierdes 8 HP de retroceso tras disparar.',
    weightBonus: 0,
    knockbackMod: 1.0,
    jumpMod: 1.0,
    windResistMod: 1.0,
    turnHeal: 0,
    damageDealtMod: 1.25,
    recoilDamage: 8,
  },
  {
    id: 'assault_vest',
    name: 'Chaleco Asalto',
    shortName: 'Chaleco',
    emoji: 'C',
    color: '#475569',
    description: '+20 HP máx. y -18% daño recibido, pero -20% velocidad al caminar.',
    weightBonus: 0.2,
    knockbackMod: 0.88,
    jumpMod: 0.92,
    windResistMod: 0.85,
    turnHeal: 0,
    damageTakenMod: 0.82,
    maxHpBonus: 20,
    speedMod: 0.8,
  },
  {
    id: 'choice_scarf',
    name: 'Pañuelo Elección',
    shortName: 'Pañuelo',
    emoji: 'P',
    color: '#38BDF8',
    description: '+35% estamina, +18% velocidad y +12% salto, pero -12 HP máximos.',
    weightBonus: -0.1,
    knockbackMod: 1.08,
    jumpMod: 1.12,
    windResistMod: 1.06,
    turnHeal: 0,
    maxHpBonus: -12,
    speedMod: 1.18,
    staminaMod: 1.35,
  },
  {
    id: 'rocky_helmet',
    name: 'Casco Dentado',
    shortName: 'Casco',
    emoji: 'D',
    color: '#B45309',
    description: 'Devuelve el 25% del daño de impactos cuerpo a cuerpo y explosiones cercanas al atacante.',
    weightBonus: 0.15,
    knockbackMod: 0.9,
    jumpMod: 0.96,
    windResistMod: 0.92,
    turnHeal: 0,
    reflectRatio: 0.25,
  },
];

export const HELD_ITEM_MAP: Record<HeldItemId, HeldItemDef> = Object.fromEntries(
  HELD_ITEMS.map((item) => [item.id, item]),
) as Record<HeldItemId, HeldItemDef>;

export function getHeldItemById(id?: HeldItemId): HeldItemDef {
  if (!id || !(id in HELD_ITEM_MAP)) return HELD_ITEM_MAP.none;
  return HELD_ITEM_MAP[id];
}

const pct = (mod: number) => `${mod > 1 ? '+' : '−'}${Math.round(Math.abs(mod - 1) * 100)}%`;

/**
 * Every effect an item really applies in the simulation, derived from its numbers (so the text
 * can never drift from the balance): what it adds (`up`) and what it costs (`down`).
 */
export function heldItemEffects(item: HeldItemDef, language: 'es' | 'en' = 'es'): { text: string; good: boolean }[] {
  const en = language === 'en';
  const out: { text: string; good: boolean }[] = [];
  const add = (text: string, good: boolean) => out.push({ text, good });
  if (item.id === 'focus_sash') add(en ? 'Survives one lethal hit at 1 HP (once, not drowning)' : 'Aguanta un golpe mortal con 1 HP (1 uso, no al ahogarse)', true);
  if (item.id === 'air_balloon') add(en ? 'Bounces out of water/lava once' : 'Rebota fuera del agua/lava 1 vez', true);
  if (item.damageDealtMod && item.damageDealtMod !== 1) add(`${pct(item.damageDealtMod)} ${en ? 'damage dealt' : 'daño causado'}`, item.damageDealtMod > 1);
  if (item.recoilDamage) add(`−${item.recoilDamage} HP ${en ? 'per shot' : 'por disparo'}`, false);
  if (item.damageTakenMod && item.damageTakenMod !== 1) add(`${pct(item.damageTakenMod)} ${en ? 'damage taken' : 'daño recibido'}`, item.damageTakenMod < 1);
  if (item.maxHpBonus) add(`${item.maxHpBonus > 0 ? '+' : '−'}${Math.abs(item.maxHpBonus)} HP ${en ? 'max' : 'máx.'}`, item.maxHpBonus > 0);
  if (item.turnHeal) add(`+${item.turnHeal} HP ${en ? 'each own turn' : 'cada turno propio'}`, true);
  if (item.reflectRatio) add(`${Math.round(item.reflectRatio * 100)}% ${en ? 'of close hits back to the attacker' : 'del daño cercano devuelto'}`, true);
  if (item.speedMod && item.speedMod !== 1) add(`${pct(item.speedMod)} ${en ? 'walk speed' : 'velocidad'}`, item.speedMod > 1);
  if (item.staminaMod && item.staminaMod !== 1) add(`${pct(item.staminaMod)} ${en ? 'stamina' : 'estamina'}`, item.staminaMod > 1);
  if (item.jumpMod !== 1) add(`${pct(item.jumpMod)} ${en ? 'jump' : 'salto'}`, item.jumpMod > 1);
  if (item.knockbackMod !== 1) add(`${pct(item.knockbackMod)} ${en ? 'knockback taken' : 'empuje recibido'}`, item.knockbackMod < 1);
  if (item.windResistMod !== 1) add(`${pct(item.windResistMod)} ${en ? 'wind drift' : 'arrastre del viento'}`, item.windResistMod < 1);
  if (item.weightBonus) add(`${item.weightBonus > 0 ? '+' : '−'}${Math.round(Math.abs(item.weightBonus) * 100)}% ${en ? 'weight' : 'peso'}`, item.weightBonus > 0);
  return out;
}

/** One-line summary for tooltips and compact labels. */
export function heldItemEffectsText(item: HeldItemDef, language: 'es' | 'en' = 'es'): string {
  const fx = heldItemEffects(item, language);
  return fx.length ? fx.map((e) => e.text).join(' · ') : language === 'en' ? 'No effect' : 'Sin efecto';
}
