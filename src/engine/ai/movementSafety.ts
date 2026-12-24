import { getHeldItemById } from '../../data/heldItems';
import { getSkinById } from '../../data/pokemonSkins';
import { getWeatherById, WeatherId } from '../../data/weather';
import { CombatResolver } from '../CombatResolver';
import { TerrainMask } from '../TerrainMask';
import {
  ControllerType,
  CrateEntity,
  getAiDifficultyLevel,
  InputState,
  GRAVITY,
  WORLD_WIDTH,
  WORM_HALF_H,
  WORM_HALF_W,
  WormEntity,
} from '../types';
import { mineAhead } from './positioning';
import { emptyInput } from './aiShared';
import type { AIController } from '../AIController';

/**
 * Checks whether stepping in `dir` has safe solid terrain ahead and won't drop into water/deep cliff.
 */
export function isDirectionSafeToWalk(
  terrain: TerrainMask,
  worm: WormEntity,
  dir: -1 | 1,
  waterLevel: number,
): boolean {
  if (worm.y + WORM_HALF_H >= waterLevel - 26) return false;
  const checkDists = [6, 14, 24, 38];
  let prevSurf = worm.y + WORM_HALF_H;
  for (const d of checkDists) {
    const tx = worm.x + dir * d;
    if (tx < 40 || tx > WORLD_WIDTH - 40) return false;
    const surface = terrain.findSurfaceY(tx, Math.max(20, prevSurf - 20), waterLevel + 8);
    if (surface === null) return false;
    // Avoid walking into water or off a steep > 48px drop
    if (surface >= waterLevel - 26) return false;
    if (surface - prevSurf > 34) return false;
    if (surface - (worm.y + WORM_HALF_H) > 48) return false;
    prevSurf = surface;
  }
  return true;
}

/**
 * Checks whether a forward jump in `dir` lands on solid ground above water.
 */
export function isDirectionSafeToJump(
  terrain: TerrainMask,
  worm: WormEntity,
  dir: -1 | 1,
  waterLevel: number,
  wind: number = 0,
  weather?: WeatherId,
): boolean {
  // Simulate the REAL forward-jump arc (same launch velocities as GameEngine: vx 155, vy -275,
  // scaled by skin/item/paralysis) instead of assuming a fixed 78px hop: the real jump travels
  // ~120-200px, which used to carry retreating AIs straight off cliffs into the water.
  const skin = getSkinById(worm.skinId);
  const item = getHeldItemById(worm.heldItem);
  const paralyzed = worm.status.paralyzeTurns > 0;
  const jumpMult =
    (worm.normalized ? 1.0 : skin.jumpMod) *
    (worm.heldItemUsed ? 1 : item.jumpMod) *
    (paralyzed ? 0.8 : 1);
  const itemSpeed = !worm.heldItemUsed && item.speedMod ? item.speedMod : 1.0;
  const baseSpeed =
    (worm.normalized ? 1.0 : skin.moveSpeedMod) *
    itemSpeed *
    (worm.evolved ? 0.9 : 1) *
    (paralyzed ? 0.6 : 1);
  // Same airborne wind push as Physics.updateWorm (wind drifts a jumping worm a long way!)
  const weatherDef = getWeatherById(weather);
  const windResist = worm.heldItemUsed ? 1.0 : item.windResistMod;
  const windAccel =
    wind *
    weatherDef.windAmplifier *
    (weatherDef.id === 'gale' ? 1.25 : 0.35) *
    (1 / CombatResolver.getEffectiveWeight(worm)) *
    windResist;
  // Surface zones can slow/speed the walk: check a short and a long variant of the jump.
  for (const zoneMod of [0.75, 1.15]) {
    if (
      !isJumpArcSafe(
        terrain,
        worm,
        dir,
        waterLevel,
        155 * baseSpeed * zoneMod,
        -275 * jumpMult,
        CombatResolver.getGravityMod(worm),
        windAccel,
      )
    ) {
      return false;
    }
  }
  return true;
}

export function isJumpArcSafe(
  terrain: TerrainMask,
  worm: WormEntity,
  dir: -1 | 1,
  waterLevel: number,
  speed: number,
  vy0: number,
  gravityMod: number,
  windAccel: number,
): boolean {
  const step = 1 / 60;
  const g = GRAVITY * gravityMod;
  let x = worm.x;
  let y = worm.y;
  let vx = dir * speed;
  let vy = vy0;
  let tumbling = false;
  for (let t = 0; t < 3; t += step) {
    vy += g * step;
    vx += windAccel * step;
    // Same sub-stepped integration as Physics.updateWorm (wall probes at 4 heights, then feet)
    const dx = vx * step;
    const dy = vy * step;
    const subSteps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2.5));
    for (let i = 0; i < subSteps; i++) {
      const testX = x + dx / subSteps;
      const leadX = testX + Math.sign(dx) * (WORM_HALF_W - 2);
      if (testX < 40 || testX > WORLD_WIDTH - 40) return false;
      if (
        dx !== 0 &&
        (terrain.isSolid(leadX, y - WORM_HALF_H + 2) ||
          terrain.isSolid(leadX, y - 8) ||
          terrain.isSolid(leadX, y) ||
          terrain.isSolid(leadX, y + 6))
      ) {
        // Real physics smacks off walls and flies BACKWARDS (often off the ledge behind)
        if (Math.abs(vx) > 95) tumbling = true;
        vx = -vx * 0.48;
        break;
      }
      x = testX;
      const testY = y + dy / subSteps;
      if (testY + WORM_HALF_H >= waterLevel - 24) return false;
      if (dy > 0 && terrain.hasGroundSupport(x, testY + WORM_HALF_H, 6)) {
        // A tumbling landing bounces/skids unpredictably: never gamble a retreat on it
        if (tumbling) return false;
        const surface = Math.round(testY + WORM_HALF_H);
        if (surface >= waterLevel - 24) return false;
        // Fast landings keep skidding (Physics: > 145 px/s), slow ones stop dead
        if (Math.abs(vx) > 145) {
          const skidDir: -1 | 1 = vx < 0 ? -1 : 1;
          for (const d of [16, 36, 60, 90]) {
            const sx = x + skidDir * d;
            if (sx < 36 || sx > WORLD_WIDTH - 36) return false;
            const s2 = terrain.findSurfaceY(sx, Math.max(20, surface - 40), waterLevel + 8);
            if (s2 === null || s2 >= waterLevel - 16 || s2 - surface > 58) return false;
          }
        }
        // Retreat keeps walking the same way after landing: the next step must be solid too
        const walkDir: -1 | 1 = dir;
        const ahead = terrain.findSurfaceY(x + walkDir * 18, Math.max(20, surface - 30), waterLevel + 8);
        if (ahead === null || ahead >= waterLevel - 16 || ahead - surface > 40) return false;
        return true;
      }
      if (dy < 0 && terrain.isSolid(x, testY - WORM_HALF_H)) {
        vy = 0;
        break;
      }
      y = testY;
    }
  }
  return false;
}

/**
 * Retreat movement differentiated by AI difficulty — strictly checks edges and water to prevent suicides!
 */
export function updateRetreat(
  aiController: AIController,
  controller: ControllerType,
  worm: WormEntity,
  dt: number,
  terrain?: TerrainMask,
  waterLevel: number = 980,
  wind: number = 0,
  weather?: WeatherId,
  crates: readonly CrateEntity[] = [],
): InputState {
  const input = emptyInput();
  const level = getAiDifficultyLevel(controller);
  if (!worm.grounded || level <= 1 || worm.stamina <= 4) return input;
  let dir: -1 | 0 | 1 = aiController.plan?.retreatDir ?? (-worm.facing as -1 | 1);
  if (dir === 0) return input;

  if (terrain) {
    if (mineAhead(worm, dir, crates) || !isDirectionSafeToWalk(terrain, worm, dir, waterLevel)) {
      // Try reversing away from cliff/water, otherwise stay put safely!
      const opp = (dir * -1) as -1 | 1;
      if (!mineAhead(worm, opp, crates) && isDirectionSafeToWalk(terrain, worm, opp, waterLevel)) {
        dir = opp;
        if (aiController.plan) aiController.plan.retreatDir = opp;
      } else {
        if (aiController.plan) aiController.plan.retreatDir = 0;
        return input;
      }
    }
  }

  if (dir < 0) input.left = true;
  else if (dir > 0) input.right = true;
  // Only hop when the worm is actually facing (and able to walk) the retreat direction: a jump
  // always launches along `facing`, and facing only updates while walking slowly on the ground.
  if (
    level >= 4 &&
    !mineAhead(worm, dir, crates, 200) &&
    worm.facing === dir &&
    Math.abs(worm.vx) < 25 &&
    Math.floor((worm.walkCycle + dt) * 2) % 5 === 4 &&
    (!terrain || isDirectionSafeToJump(terrain, worm, dir, waterLevel, wind, weather))
  ) {
    input.jumpForward = true;
  }
  return input;
}
