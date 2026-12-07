import { getHeldItemById } from '../data/heldItems';
import { getSkinById } from '../data/pokemonSkins';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TerrainMask } from './TerrainMask';
import { WORM_HALF_H, WORM_HALF_W, WormEntity } from './types';

export const WORM_WALK_SPEED = 78; // px/s

/**
 * Single shared calculation for worm walk speed multiplier, used identically by
 * authoritative fixedStep AND client-side online prediction (prevents desync/jitter).
 */
export function computeWormWalkSpeedMult(
  worm: WormEntity,
  surfaceZones?: SurfaceZoneManager,
  normalizeStats: boolean = false,
): number {
  const skin = getSkinById(worm.skinId);
  const heldItem = getHeldItemById(worm.heldItem);
  const paralyzed = worm.status.paralyzeTurns > 0;
  const baseSpeed = normalizeStats || worm.normalized ? 1.0 : skin.moveSpeedMod;
  const evoSpeedMod = worm.evolved ? 0.9 : 1.0;
  const itemSpeedMod =
    !worm.heldItemUsed && heldItem.speedMod ? heldItem.speedMod : 1.0;
  const zoneWalkMod = surfaceZones
    ? surfaceZones.getWalkSpeedModifier(worm.x, worm.y)
    : 1.0;
  return baseSpeed * evoSpeedMod * itemSpeedMod * zoneWalkMod * (paralyzed ? 0.6 : 1.0);
}

export function computeWormJumpMult(
  worm: WormEntity,
  normalizeStats: boolean = false,
): number {
  const skin = getSkinById(worm.skinId);
  const heldItem = getHeldItemById(worm.heldItem);
  const paralyzed = worm.status.paralyzeTurns > 0;
  const baseJump = normalizeStats || worm.normalized ? 1.0 : skin.jumpMod;
  const itemJumpMod = worm.heldItemUsed ? 1.0 : heldItem.jumpMod;
  return baseJump * itemJumpMod * (paralyzed ? 0.8 : 1.0);
}

export interface WalkStepOutcome {
  moved: boolean;
  climbed: number;
  staminaCost: number;
}

/**
 * Shared horizontal ground-walk step applied by both fixedStep and predictLocalControls.
 */
export function applyWormWalkStep(params: {
  worm: WormEntity;
  moveDir: -1 | 1;
  dt: number;
  terrain: TerrainMask;
  surfaceZones?: SurfaceZoneManager;
  normalizeStats?: boolean;
  consumeStamina?: boolean;
  syncPrev?: boolean;
}): WalkStepOutcome {
  const {
    worm,
    moveDir,
    dt,
    terrain,
    surfaceZones,
    normalizeStats = false,
    consumeStamina = true,
    syncPrev = false,
  } = params;

  if (worm.facing !== moveDir) {
    // Classic Worms crisp turn-in-place on the first frame so turning toward a cliff never walks off!
    worm.facing = moveDir;
    return { moved: false, climbed: 0, staminaCost: 0 };
  }
  if (consumeStamina && worm.stamina <= 0.5) {
    return { moved: false, climbed: 0, staminaCost: 0 };
  }

  const speedMult = computeWormWalkSpeedMult(worm, surfaceZones, normalizeStats);
  const stepDx = moveDir * WORM_WALK_SPEED * speedMult * dt;
  const res = terrain.tryWalkStep(
    worm.x,
    worm.y,
    stepDx,
    WORM_HALF_W - 2,
    WORM_HALF_H,
    8,
    8,
  );
  if (!res.moved) {
    return { moved: false, climbed: 0, staminaCost: 0 };
  }

  const climbed = Math.max(0, worm.y - res.y);
  worm.x = res.x;
  worm.y = res.y;
  if (syncPrev) {
    worm.prevX = res.x;
    worm.prevY = res.y;
  }
  worm.grounded = res.grounded;
  worm.walkCycle += dt * 11;
  worm.slopeAngle = terrain.getSlopeAngle(worm.x, worm.y + WORM_HALF_H);
  const staminaCost = dt * 25 + climbed * 0.45;
  if (consumeStamina) {
    worm.stamina = Math.max(0, worm.stamina - staminaCost);
  }
  return { moved: true, climbed, staminaCost };
}
