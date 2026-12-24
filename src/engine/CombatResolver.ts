import { getHeldItemById } from '../data/heldItems';
import { getSkinById } from '../data/pokemonSkins';
import { ElementType, getTypeEffectiveness } from '../data/typeChart';
import { getWeaponById, StatusEffectType, WeaponId } from '../data/weapons';
import { getSignatureKindForSkin } from '../data/signatureMoves';
import { getWeatherById, WeatherId } from '../data/weather';
import { PRNG } from './PRNG';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TerrainMask } from './TerrainMask';
import { WormEntity } from './types';

export interface BlastHitResult {
  wormId: string;
  damage: number;
  knockbackVx: number;
  knockbackVy: number;
  effectivenessLabel: string | null;
  effectivenessCategory: 'super' | 'neutral' | 'weak' | 'immune';
  typeMultiplier: number;
  appliedStatus: StatusEffectType | null;
  passiveTriggered: string | null;
  grudgeTriggered?: boolean;
  tombstoneCover?: boolean;
  bushCover?: boolean;
  reflectedDamage?: number;
  /** Readable multipliers behind this hit (e.g. "×1.75 Tipo", "+25% Vidasfera"), for the damage breakdown. */
  factors?: string[];
}

export type MeleeHitResult = BlastHitResult;

export const FALL_DAMAGE_THRESHOLD = 480; // px/s

/** "+25% Vidasfera" / "-18% Chaleco Asalto" for a damage multiplier. */
export function formatDamageFactor(mult: number, label: string): string {
  const pct = Math.round((mult - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}% ${label}`;
}

/**
 * Type effectiveness of an attack, honouring Adaptación (hybrid signature): while armed, the
 * attacker's own type is used instead of the weapon's when it is more effective on that target.
 */
export function effectivenessFor(
  attackType: ElementType,
  defender: WormEntity,
  attacker: WormEntity | undefined,
): ReturnType<typeof getTypeEffectiveness> & { adapted?: boolean } {
  const eff = getTypeEffectiveness(attackType, defender.type);
  if (
    attacker &&
    attacker.signatureArmed &&
    attacker.type !== attackType &&
    getSignatureKindForSkin(attacker.skinId) === 'adapt'
  ) {
    const own = getTypeEffectiveness(attacker.type, defender.type);
    if (own.multiplier > eff.multiplier) return { ...own, adapted: true };
  }
  return eff;
}
export const FALL_DAMAGE_FACTOR = 0.045;

export class CombatResolver {
  /** Species gravity (floaty or heavy), equal for everyone in Ranked / Competitive. */
  static getGravityMod(worm: WormEntity): number {
    return worm.normalized ? 1.0 : getSkinById(worm.skinId).gravityMod;
  }

  /**
   * Computes a worm's effective weight considering species, evolution (+0.22), and held item.
   */
  static getEffectiveWeight(worm: WormEntity): number {
    const baseWeight = worm.normalized ? 1.0 : getSkinById(worm.skinId).weight;
    const item = getHeldItemById(worm.heldItem);
    const evoBonus = worm.evolved ? 0.22 : 0;
    const itemBonus = worm.heldItemUsed ? 0 : item.weightBonus;
    return Math.max(0.55, baseWeight + evoBonus + itemBonus);
  }

  /**
   * Computes knockback resistance multiplier from species, weight, evolution, and held item.
   */
  static getEffectiveKnockbackMod(worm: WormEntity): number {
    const baseKb = worm.normalized ? 1.0 : getSkinById(worm.skinId).knockbackTakenMod;
    const item = getHeldItemById(worm.heldItem);
    const itemMod = worm.heldItemUsed ? 1.0 : item.knockbackMod;
    const evoMod = worm.evolved ? 0.85 : 1.0;
    return Math.max(0.42, baseKb * itemMod * evoMod);
  }

  static getEffectiveBlastRadius(
    attacker: WormEntity | undefined,
    weaponId: WeaponId,
    baseRadius: number,
  ): number {
    if (!attacker || baseRadius <= 0 || attacker.normalized) return baseRadius;
    const weapon = getWeaponById(weaponId);
    const skin = getSkinById(attacker.skinId);
    if (weapon.isSpecialOrAir && skin.specialBlastRadiusMod && skin.specialBlastRadiusMod > 1.0) {
      return Math.round(baseRadius * skin.specialBlastRadiusMod);
    }
    return baseRadius;
  }

  static computeFalloff(distance: number, blastRadius: number): number {
    if (blastRadius <= 0) return 1.0;
    if (distance <= 4) return 1.0;
    const raw = 1 - (distance / blastRadius) * 0.7;
    return Math.max(0.3, Math.min(1.0, raw));
  }

  static getAttackerPassiveMod(
    attacker: WormEntity | undefined,
    weaponId: WeaponId | 'mine',
    worms?: readonly WormEntity[],
    surfaceZones?: SurfaceZoneManager,
    weather?: WeatherId,
  ): { damageMod: number; knockbackMod: number; passiveName: string | null; factors: string[] } {
    const factors: string[] = [];
    if (!attacker || weaponId === 'mine' || attacker.normalized) {
      return { damageMod: 1.0, knockbackMod: 1.0, passiveName: null, factors };
    }
    const weapon = getWeaponById(weaponId);
    const skin = getSkinById(attacker.skinId);
    let damageMod = 1.0;
    let knockbackMod = 1.0;
    let passiveName: string | null = null;
    /** Multiplies the damage and remembers why. */
    const mul = (m: number, label: string) => {
      damageMod *= m;
      if (m !== 1) factors.push(formatDamageFactor(m, label));
    };

    // Low-HP damage passive (Mar Llamas, Aura Combativa, Jaqueca, Hoja Aguda...)
    if (
      skin.lowHpDamageBonus &&
      attacker.hp / Math.max(1, attacker.maxHp) <= skin.lowHpDamageBonus.thresholdRatio
    ) {
      mul(skin.lowHpDamageBonus.damageMod, skin.passiveName);
      passiveName = skin.passiveName;
    }

    // Melee passive (Agallas, Espada Lamento, Experto Acero, Impulso Ígneo...)
    if (weapon.isMelee && skin.meleeDamageMod && skin.meleeDamageMod > 1.0) {
      mul(skin.meleeDamageMod, skin.passiveName);
      if (skin.meleeKnockbackMod) {
        knockbackMod *= skin.meleeKnockbackMod;
      }
      passiveName = skin.passiveName;
    }

    // Status-triggered bonus (Machworm Agallas, Psyduworm Jaqueca...)
    if (skin.statusAttackDamageMod && skin.statusAttackDamageMod > 1.0) {
      const hasStatus =
        attacker.status.burnTurns > 0 ||
        attacker.status.poisonTurns > 0 ||
        attacker.status.paralyzeTurns > 0;
      if (hasStatus) {
        mul(skin.statusAttackDamageMod, skin.passiveName);
        passiveName = skin.passiveName;
      }
    }

    // Special weapon damage bonus (Alakaworm, Chandelworm, Mewtworm, Rayquaworm, Zapworm...)
    if (weapon.isSpecialOrAir && skin.specialDamageMod && skin.specialDamageMod > 1.0) {
      mul(skin.specialDamageMod, skin.passiveName);
      passiveName = skin.passiveName;
    }

    // STAB bonus for species with explicit STAB mastery
    if (skin.stabBonusMod && skin.stabBonusMod > 1.0 && weapon.type === attacker.type) {
      mul(skin.stabBonusMod, skin.passiveName);
      passiveName = passiveName ?? skin.passiveName;
    }

    // Evolved worm bonus (+15% outgoing damage)
    if (attacker.evolved) {
      mul(1.15, 'Evolución');
    }

    // Ghost synergy: near tombstone (+15%) or standing in Cursed Zone (+20%)
    if (attacker.type === 'ghost') {
      const nearTombstone =
        worms?.some(
          (w) =>
            !w.alive &&
            w.tombstoneX !== undefined &&
            w.tombstoneY !== undefined &&
            Math.hypot(w.tombstoneX - attacker.x, w.tombstoneY - attacker.y) <= 95,
        ) ?? false;
      if (nearTombstone) {
        mul(1.15, 'Alma Cargada');
        passiveName = passiveName ?? 'Alma Cargada';
      }
      if (surfaceZones?.isInCursedZone(attacker.x, attacker.y)) {
        mul(1.2, 'Zona Maldita');
        passiveName = 'Zona Maldita';
      }
    }

    // Held item offensive modifier (Life Orb: +25% outgoing damage)
    const atkItem = getHeldItemById(attacker.heldItem);
    if (!attacker.heldItemUsed && atkItem.damageDealtMod && atkItem.damageDealtMod !== 1.0) {
      mul(atkItem.damageDealtMod, atkItem.name);
      passiveName = passiveName ?? atkItem.name;
    }

    // Weather type damage modifier
    if (weather) {
      const wDef = getWeatherById(weather);
      const wMod = wDef.typeDamageMods[weapon.type];
      if (wMod) {
        mul(wMod, wDef.name);
      }
    }

    return { damageMod, knockbackMod, passiveName, factors };
  }

  /**
   * Checks if any dead worm's tombstone lies between (cx, cy) and (tx, ty) acting as light cover.
   */
  private static hasTombstoneCover(
    cx: number,
    cy: number,
    tx: number,
    ty: number,
    worms: readonly WormEntity[],
  ): boolean {
    const segDx = tx - cx;
    const segDy = ty - cy;
    const segLenSq = segDx * segDx + segDy * segDy;
    if (segLenSq < 196) return false; // Too close (< 14px)
    for (const w of worms) {
      if (w.alive || w.tombstoneX === undefined || w.tombstoneY === undefined) continue;
      const t = Math.max(
        0,
        Math.min(1, ((w.tombstoneX - cx) * segDx + (w.tombstoneY - cy) * segDy) / segLenSq),
      );
      if (t <= 0.12 || t >= 0.92) continue;
      const px = cx + segDx * t;
      const py = cy + segDy * t;
      if (Math.hypot(w.tombstoneX - px, w.tombstoneY - py) <= 22) {
        return true;
      }
    }
    return false;
  }

  static resolveExplosion(params: {
    cx: number;
    cy: number;
    blastRadius: number;
    baseDamage: number;
    weaponKnockback: number;
    attackType: ElementType | 'neutral_mine';
    weaponId: WeaponId | 'mine';
    attacker?: WormEntity;
    worms: readonly WormEntity[];
    statusEffect?: { type: StatusEffectType; chance: number };
    rng: PRNG;
    isExplosion?: boolean;
    weather?: WeatherId;
    surfaceZones?: SurfaceZoneManager;
    disableRng?: boolean;
  }): BlastHitResult[] {
    const {
      cx,
      cy,
      blastRadius,
      baseDamage,
      weaponKnockback,
      attackType,
      weaponId,
      attacker,
      worms,
      statusEffect,
      rng,
      isExplosion = true,
      weather,
      surfaceZones,
      disableRng = false,
    } = params;

    const results: BlastHitResult[] = [];
    const hitMargin = 14;
    const atkPassive = CombatResolver.getAttackerPassiveMod(
      attacker,
      weaponId,
      worms,
      surfaceZones,
      weather,
    );

    for (const worm of worms) {
      if (!worm.alive || worm.hp <= 0) continue;
      const dx = worm.x - cx;
      const dy = worm.y - cy;
      const dist = Math.hypot(dx, dy);
      const effectiveDist = Math.max(0, dist - hitMargin);

      if (effectiveDist > blastRadius) continue;

      const falloff = CombatResolver.computeFalloff(effectiveDist, blastRadius);
      const eff =
        attackType === 'neutral_mine'
          ? {
              multiplier: 1.0,
              knockbackMod: 1.0,
              category: 'neutral' as const,
              label: null,
            }
          : effectivenessFor(attackType, worm, attacker);
      const defenderSkin = getSkinById(worm.skinId);
      const factors: string[] = [];
      if (eff.multiplier !== 1) factors.push(`×${eff.multiplier} ${'adapted' in eff && eff.adapted ? 'Adaptación' : 'Tipo'}`);
      factors.push(...atkPassive.factors);

      let defenderDamageMod = 1.0;
      let defenderKbMod = CombatResolver.getEffectiveKnockbackMod(worm);
      let passiveTriggered: string | null = atkPassive.passiveName;
      let grudgeTriggered = false;
      let tombstoneCover = false;
      let bushCover = false;

      if (isExplosion && !worm.normalized && defenderSkin.explosionDamageTakenMod < 1.0) {
        defenderDamageMod *= defenderSkin.explosionDamageTakenMod;
        factors.push(formatDamageFactor(defenderSkin.explosionDamageTakenMod, defenderSkin.passiveName));
        passiveTriggered = defenderSkin.passiveName;
      }

      // Defensive held item (Assault Vest: -18% damage taken)
      const defItem = getHeldItemById(worm.heldItem);
      if (!worm.heldItemUsed && defItem.damageTakenMod && defItem.damageTakenMod !== 1.0) {
        defenderDamageMod *= defItem.damageTakenMod;
        factors.push(formatDamageFactor(defItem.damageTakenMod, defItem.name));
        passiveTriggered = passiveTriggered ?? defItem.name;
      }

      // First-hit damage reduction (Dragoworm Compensación, Mimiworm Disfraz)
      if (
        defenderSkin.firstHitDamageMod &&
        defenderSkin.firstHitDamageMod < 1.0 &&
        worm.compensatedReady &&
        worm.hp >= worm.maxHp
      ) {
        defenderDamageMod *= defenderSkin.firstHitDamageMod;
        factors.push(formatDamageFactor(defenderSkin.firstHitDamageMod, defenderSkin.passiveName));
        passiveTriggered = defenderSkin.passiveName;
      }

      // Grudge / Rencor (+18% damage against your nemesis!)
      if (attacker && attacker.grudgeTargetWormId && attacker.grudgeTargetWormId === worm.id) {
        defenderDamageMod *= 1.18;
        factors.push(formatDamageFactor(1.18, 'Rencor'));
        grudgeTriggered = true;
      }

      // Tombstone cover (-25% damage & knockback)
      if (isExplosion && CombatResolver.hasTombstoneCover(cx, cy, worm.x, worm.y, worms)) {
        defenderDamageMod *= 0.75;
        defenderKbMod *= 0.75;
        factors.push(formatDamageFactor(0.75, 'Cobertura'));
        tombstoneCover = true;
      }

      // Bush cover (-20% explosion damage unless hit by Fire!)
      if (isExplosion && attackType !== 'fire' && surfaceZones?.hasBushCover(worm.x, worm.y)) {
        defenderDamageMod *= 0.8;
        factors.push(formatDamageFactor(0.8, 'Arbusto'));
        bushCover = true;
      }

      const rawDamage =
        baseDamage *
        falloff *
        eff.multiplier *
        atkPassive.damageMod *
        defenderDamageMod;
      const damage = Math.max(1, Math.round(rawDamage));

      let dirX = dist > 0.01 ? dx / dist : rng.range(-0.4, 0.4);
      let dirY = dist > 0.01 ? dy / dist : -1;
      if (dirY > -0.35) {
        dirY = -0.35 - (1 - Math.abs(dirX)) * 0.4;
      }
      const nLen = Math.hypot(dirX, dirY) || 1;
      dirX /= nLen;
      dirY /= nLen;

      const kbSpeed =
        310 *
        falloff *
        weaponKnockback *
        eff.knockbackMod *
        atkPassive.knockbackMod *
        defenderKbMod;

      let appliedStatus: StatusEffectType | null = null;
      const statusPasses =
        statusEffect &&
        (disableRng ? statusEffect.chance >= 1.0 : rng.chance(statusEffect.chance));
      if (statusEffect && statusPasses) {
        if (CombatResolver.canApplyStatus(worm, statusEffect.type)) {
          appliedStatus = statusEffect.type;
        }
      }

      // Rocky Helmet reflects 25% of close-range blast damage back to attacker
      let reflectedDamage = 0;
      if (
        attacker &&
        attacker.id !== worm.id &&
        !worm.heldItemUsed &&
        defItem.reflectRatio &&
        defItem.reflectRatio > 0 &&
        Math.hypot(attacker.x - worm.x, attacker.y - worm.y) <= 130
      ) {
        reflectedDamage = Math.max(1, Math.round(damage * defItem.reflectRatio));
      }

      results.push({
        wormId: worm.id,
        damage,
        knockbackVx: dirX * kbSpeed,
        knockbackVy: dirY * kbSpeed,
        effectivenessLabel: eff.label,
        effectivenessCategory: eff.category,
        typeMultiplier: eff.multiplier,
        appliedStatus,
        passiveTriggered,
        grudgeTriggered,
        tombstoneCover,
        bushCover,
        reflectedDamage,
        factors,
      });
    }

    return results;
  }

  /**
   * Resolves a directional melee strike (Cola Férrea), respecting solid terrain walls/rock.
   */
  static resolveMelee(params: {
    attacker: WormEntity;
    weaponId: WeaponId;
    dirX: number;
    dirY: number;
    worms: readonly WormEntity[];
    terrain?: TerrainMask;
    weather?: WeatherId;
    surfaceZones?: SurfaceZoneManager;
  }): MeleeHitResult[] {
    const { attacker, weaponId, dirX, dirY, worms, terrain, weather, surfaceZones } = params;
    const weapon = getWeaponById(weaponId);
    const atkPassive = CombatResolver.getAttackerPassiveMod(
      attacker,
      weaponId,
      worms,
      surfaceZones,
      weather,
    );
    const results: MeleeHitResult[] = [];

    const reach = weapon.blastRadius;
    const strikeCenterX = attacker.x + dirX * (reach * 0.55);
    const strikeCenterY = attacker.y + dirY * (reach * 0.55);

    for (const worm of worms) {
      if (!worm.alive || worm.hp <= 0 || worm.id === attacker.id) continue;
      const dist = Math.hypot(worm.x - strikeCenterX, worm.y - strikeCenterY);
      if (dist > reach * 0.85 + 12) continue;

      if (terrain) {
        const vx = worm.x - attacker.x;
        const vy = worm.y - attacker.y;
        const segLen = Math.hypot(vx, vy);
        if (segLen > 8) {
          const hit = terrain.raycast(
            attacker.x,
            attacker.y - 2,
            vx / segLen,
            vy / segLen,
            segLen - 6,
            2,
          );
          if (hit) continue;
        }
      }

      const eff = effectivenessFor(weapon.type, worm, attacker);
      const defenderSkin = getSkinById(worm.skinId);
      const factors: string[] = [];
      if (eff.multiplier !== 1) factors.push(`×${eff.multiplier} ${'adapted' in eff && eff.adapted ? 'Adaptación' : 'Tipo'}`);
      factors.push(...atkPassive.factors);

      let defenderDamageMod = 1.0;
      let passiveTriggered = atkPassive.passiveName;
      let grudgeTriggered = false;

      if (
        defenderSkin.firstHitDamageMod &&
        defenderSkin.firstHitDamageMod < 1.0 &&
        worm.compensatedReady &&
        worm.hp >= worm.maxHp
      ) {
        defenderDamageMod *= defenderSkin.firstHitDamageMod;
        factors.push(formatDamageFactor(defenderSkin.firstHitDamageMod, defenderSkin.passiveName));
        passiveTriggered = defenderSkin.passiveName;
      }

      if (attacker.grudgeTargetWormId && attacker.grudgeTargetWormId === worm.id) {
        defenderDamageMod *= 1.18;
        factors.push(formatDamageFactor(1.18, 'Rencor'));
        grudgeTriggered = true;
      }

      const defItem = getHeldItemById(worm.heldItem);
      if (!worm.heldItemUsed && defItem.damageTakenMod && defItem.damageTakenMod !== 1.0) {
        defenderDamageMod *= defItem.damageTakenMod;
        factors.push(formatDamageFactor(defItem.damageTakenMod, defItem.name));
        passiveTriggered = passiveTriggered ?? defItem.name;
      }

      const damage = Math.max(
        1,
        Math.round(
          weapon.baseDamage *
            eff.multiplier *
            atkPassive.damageMod *
            defenderDamageMod,
        ),
      );

      const reflectedDamage =
        !worm.heldItemUsed && defItem.reflectRatio && defItem.reflectRatio > 0
          ? Math.max(1, Math.round(damage * defItem.reflectRatio))
          : 0;

      let kx = dirX;
      let ky = Math.min(dirY, -0.22);
      const len = Math.hypot(kx, ky) || 1;
      kx /= len;
      ky /= len;

      const speed =
        305 *
        weapon.knockback *
        eff.knockbackMod *
        atkPassive.knockbackMod *
        CombatResolver.getEffectiveKnockbackMod(worm);

      results.push({
        wormId: worm.id,
        damage,
        knockbackVx: kx * speed,
        knockbackVy: ky * speed,
        effectivenessLabel: eff.label,
        effectivenessCategory: eff.category,
        typeMultiplier: eff.multiplier,
        appliedStatus: null,
        passiveTriggered,
        grudgeTriggered,
        reflectedDamage,
        factors,
      });
    }

    return results;
  }

  static computeFallDamage(worm: WormEntity, impactVy: number): number {
    const skin = getSkinById(worm.skinId);
    if (!worm.normalized && skin.immuneToFallDamage) return 0;
    if (impactVy <= FALL_DAMAGE_THRESHOLD) return 0;
    return Math.max(
      1,
      Math.round((impactVy - FALL_DAMAGE_THRESHOLD) * FALL_DAMAGE_FACTOR),
    );
  }

  static canApplyStatus(worm: WormEntity, status: StatusEffectType): boolean {
    if (worm.normalized) return true;
    const skin = getSkinById(worm.skinId);
    if (status === 'burn' && skin.immuneToBurn) return false;
    if (status === 'paralyze' && skin.immuneToParalyze) return false;
    if (status === 'poison' && skin.immuneToPoison) return false;
    return true;
  }

  static applyStatus(
    worm: WormEntity,
    status: StatusEffectType,
    ownerTeamId?: string,
    currentTurn?: number,
  ): boolean {
    if (!CombatResolver.canApplyStatus(worm, status)) return false;
    if (status === 'burn') {
      worm.status.burnTurns = 2;
      worm.status.burnOwnerTeamId = ownerTeamId;
    } else if (status === 'poison') {
      worm.status.poisonTurns = 3;
      worm.status.poisonOwnerTeamId = ownerTeamId;
    } else if (status === 'paralyze') {
      worm.status.paralyzeTurns = 1;
      worm.status.paralyzeAppliedTurn = currentTurn;
    }
    return true;
  }

  static resolveStatusTicks(
    worms: readonly WormEntity[],
    onlyTeamId?: string,
  ): {
    wormId: string;
    damage: number;
    status: 'burn' | 'poison';
    ownerTeamId?: string;
  }[] {
    const ticks: {
      wormId: string;
      damage: number;
      status: 'burn' | 'poison';
      ownerTeamId?: string;
    }[] = [];
    for (const worm of worms) {
      if (!worm.alive || worm.hp <= 0) continue;
      if (onlyTeamId && worm.teamId !== onlyTeamId) continue;

      if (worm.status.burnTurns > 0) {
        worm.status.burnTurns--;
        worm.hp = Math.max(0, worm.hp - 6);
        worm.compensatedReady = false;
        ticks.push({
          wormId: worm.id,
          damage: 6,
          status: 'burn',
          ownerTeamId: worm.status.burnOwnerTeamId,
        });
      }
      if (worm.alive && worm.hp > 0 && worm.status.poisonTurns > 0) {
        worm.status.poisonTurns--;
        worm.hp = Math.max(0, worm.hp - 5);
        worm.compensatedReady = false;
        ticks.push({
          wormId: worm.id,
          damage: 5,
          status: 'poison',
          ownerTeamId: worm.status.poisonOwnerTeamId,
        });
      }
    }
    return ticks;
  }
}
