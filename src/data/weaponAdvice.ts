import { ElementType, getTypeEffectiveness } from './typeChart';
import { WEAPONS, WeaponDef, WeaponId } from './weapons';

/**
 * Super-effective weapons with ammo against a target type, best first (multiplier × base damage).
 * Shared by the Arsenal's «Recomendadas» row and the newcomer tips.
 */
export function recommendWeapons(
  ammo: Partial<Record<WeaponId, number>>,
  enemyType: ElementType | null,
  turnNumber: number,
  unlockAllTurn1 = false,
  limit = 4,
): { weapon: WeaponDef; multiplier: number }[] {
  if (!enemyType) return [];
  const out: { weapon: WeaponDef; multiplier: number; score: number }[] = [];
  for (const w of WEAPONS) {
    if (w.baseDamage <= 0) continue;
    if ((ammo[w.id] ?? 0) <= 0) continue;
    if (!unlockAllTurn1 && w.unlockTurn > turnNumber) continue;
    const eff = getTypeEffectiveness(w.type, enemyType);
    if (eff.category !== 'super') continue;
    out.push({ weapon: w, multiplier: eff.multiplier, score: eff.multiplier * w.baseDamage });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map(({ weapon, multiplier }) => ({ weapon, multiplier }));
}
