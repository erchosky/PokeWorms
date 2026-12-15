import { WeaponId } from '../../data/weapons';
import type { ProjectileEntity } from '../types';

/** Wire-format helpers for network snapshots (quantisation and Infinity-safe ammo encoding). */

export function q1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function q3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function encodeAmmo(ammo: Record<WeaponId, number>): Record<WeaponId, number> {
  const out = {} as Record<WeaponId, number>;
  for (const k in ammo) {
    const v = ammo[k as WeaponId];
    out[k as WeaponId] = v === Infinity ? -1 : v;
  }
  return out;
}

export function decodeAmmoInPlace(
  target: Record<WeaponId, number>,
  src: Record<WeaponId, number>,
): void {
  for (const k in src) {
    const v = src[k as WeaponId];
    target[k as WeaponId] = v === -1 || v === null || v === undefined ? Infinity : v;
  }
}

/**
 * Projectile fields fixed at launch. Deltas send them once per projectile (and on keyframes);
 * clients copy them over by id (networkApply.mergeProjectileLaunchData).
 */
export const PROJECTILE_LAUNCH_KEYS = [
  'weaponId', 'kind', 'ownerWormId', 'ownerTeamId', 'type', 'radius', 'restitution',
  'affectedByWind', 'gravityScale', 'baseDamage', 'blastRadius', 'knockback', 'destroysTerrain',
  'statusEffect', 'originX', 'originY', 'perfectShot',
] as const satisfies readonly (keyof ProjectileEntity)[];
