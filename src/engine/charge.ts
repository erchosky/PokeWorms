import { CHARGE_PER_SECOND, FIXED_DT } from './types';

export const PERFECT_MIN = 0.72;
export const PERFECT_MAX = 0.82;

export function isPerfectPower(power: number): boolean {
  return power >= PERFECT_MIN && power <= PERFECT_MAX;
}

/** Locally the release tick advances charge once. A remote player sends the
 * current predicted charge, subject to the server's validation and latency. */
export function releasePower(ratio: number, remote: boolean): number {
  return Math.max(.15, Math.min(1, ratio + (remote ? 0 : FIXED_DT * CHARGE_PER_SECOND)));
}
