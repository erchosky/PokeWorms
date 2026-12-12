import { getWeaponById, WEAPONS, WeaponId } from '../data/weapons';
import { getWeatherById, WeatherId } from '../data/weather';
import { PRNG } from './PRNG';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TerrainMask } from './TerrainMask';
import {
  ControllerType,
  CrateEntity,
  getAiDifficultyLevel,
  InputState,
  TeamState,
  WormEntity,
} from './types';
import { AIPlan, AIActionCommand, emptyInput, SerializedAIState, WEAPON_MEMORY } from './ai/aiShared';
import * as shotSys from './ai/shotPlanning';
import { choosePickup, mineAhead, spreadDirection } from './ai/positioning';
import * as moveSys from './ai/movementSafety';
export type { AiPersonality, AIPlan, AIActionCommand, SerializedAIState } from './ai/aiShared';
export { getAiPersonality } from './ai/aiShared';

export class AIController {
  plan: AIPlan | null = null;
  private plannedForWormId: string | null = null;
  private plannedTurn: number = -1;
  private clickFailedCount: number = 0;
  private weaponHistory = new Map<string, WeaponId[]>();

  reset(): void {
    this.plan = null;
    this.plannedForWormId = null;
    this.plannedTurn = -1;
    this.clickFailedCount = 0;
    this.weaponHistory.clear();
  }

  private rememberWeapon(teamId: string, weaponId: WeaponId | undefined): void {
    if (!weaponId) return;
    const prev = this.weaponHistory.get(teamId) ?? [];
    this.weaponHistory.set(teamId, [weaponId, ...prev].slice(0, WEAPON_MEMORY));
  }

  exportState(): SerializedAIState {
    return {
      plan: this.plan
        ? {
            ...this.plan,
            targetClickPoint: this.plan.targetClickPoint
              ? { ...this.plan.targetClickPoint }
              : undefined,
          }
        : null,
      plannedForWormId: this.plannedForWormId,
      plannedTurn: this.plannedTurn,
      clickFailedCount: this.clickFailedCount,
      weaponHistory: Object.fromEntries(
        [...this.weaponHistory.entries()].map(([k, v]) => [k, [...v]]),
      ),
    };
  }

  restoreState(saved: SerializedAIState | undefined): void {
    if (!saved) {
      this.reset();
      return;
    }
    this.plan = saved.plan
      ? {
          ...saved.plan,
          targetClickPoint: saved.plan.targetClickPoint
            ? { ...saved.plan.targetClickPoint }
            : undefined,
        }
      : null;
    this.plannedForWormId = saved.plannedForWormId ?? null;
    this.plannedTurn = typeof saved.plannedTurn === 'number' ? saved.plannedTurn : -1;
    this.clickFailedCount = Number(saved.clickFailedCount) || 0;
    this.weaponHistory.clear();
    for (const [teamId, list] of Object.entries(saved.weaponHistory ?? {})) {
      if (Array.isArray(list)) this.weaponHistory.set(teamId, list.slice(0, WEAPON_MEMORY));
    }
  }

  /**
   * Called by GameEngine if an AI targeted click (e.g. Teleport) failed so AI can immediately pick a fallback.
   */
  notifyClickFailed(): void {
    this.clickFailedCount++;
    if (this.plan) {
      this.plan.stage = 'planning';
      this.plan.targetClickPoint = undefined;
      this.plan.stageTimer = 0.1;
    }
  }

  /**
   * Retreat movement differentiated by AI difficulty — strictly checks edges and water to prevent suicides!
   */
  updateRetreat(
    controller: ControllerType,
    worm: WormEntity,
    dt: number,
    terrain?: TerrainMask,
    waterLevel: number = 980,
    wind: number = 0,
    weather?: WeatherId,
    crates: readonly CrateEntity[] = [],
  ): InputState {
    return moveSys.updateRetreat(this, controller, worm, dt, terrain, waterLevel, wind, weather, crates);
  }

  /**
   * Produces frame-by-frame controls: walks FIRST, then calculates exact 1/60s ballistic shot from actual position.
   */
  update(params: {
    dt: number;
    turnCount: number;
    controller: ControllerType;
    worm: WormEntity;
    team: TeamState;
    worms: readonly WormEntity[];
    terrain: TerrainMask;
    wind: number;
    weather?: WeatherId;
    waterLevel: number;
    rng: PRNG;
    isCharging: boolean;
    crates?: readonly CrateEntity[];
    surfaceZones?: SurfaceZoneManager;
    /** Weapon an enemy fired last turn: copying it every time looks robotic. */
    repeatedBlastRadius?: number;
    lastEnemyWeaponId?: WeaponId;
  }): AIActionCommand {
    const {
      dt,
      turnCount,
      controller,
      worm,
      team,
      worms,
      terrain,
      wind,
      weather,
      waterLevel,
      rng,
      isCharging,
      crates = [],
      surfaceZones,
      lastEnemyWeaponId,
    } = params;

    const cmd: AIActionCommand = { input: emptyInput() };

    // Initialize turn plan: decide whether to reposition first BEFORE solving ballistics
    if (
      !this.plan ||
      this.plannedForWormId !== worm.id ||
      this.plannedTurn !== turnCount
    ) {
      this.plannedForWormId = worm.id;
      this.plannedTurn = turnCount;
      this.clickFailedCount = 0;
      const enemies = worms.filter(
        (w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId,
      );
      const nearest = enemies.sort(
        (a, b) =>
          (a.x - worm.x) * (a.x - worm.x) +
          (a.y - worm.y) * (a.y - worm.y) -
          ((b.x - worm.x) * (b.x - worm.x) + (b.y - worm.y) * (b.y - worm.y)),
      )[0];
      const towardEnemy: -1 | 1 = nearest && nearest.x < worm.x ? -1 : 1;
      const aiLevel = getAiDifficultyLevel(controller);
      const safe = (dir: -1 | 1) => !mineAhead(worm, dir, crates) &&
        moveSys.isDirectionSafeToWalk(terrain, worm, dir, waterLevel);
      const nearbyCrate = aiLevel >= 2 && worm.stamina > 15 ? choosePickup(worm, crates, safe) : undefined;
      const spread = aiLevel >= 3 && worm.stamina > 25
        ? spreadDirection(worm, worms, params.repeatedBlastRadius ?? 0) : 0;
      const walkDirCandidate = nearbyCrate ? (nearbyCrate.x < worm.x ? -1 : 1) : spread || towardEnemy;
      const shouldWalk = !!nearbyCrate ||
        (aiLevel >= 2 && worm.stamina > 25 && safe(walkDirCandidate) &&
          (!!spread || rng.chance(0.28 + aiLevel * 0.1)));
      this.plan = {
        weaponId: 'flamethrower',
        targetWormId: nearest?.id ?? worm.id,
        desiredFacing: towardEnemy,
        desiredAimAngle: 0.45,
        desiredPower: 0.55,
        stage: shouldWalk ? 'walking' : 'planning',
        pickupId: nearbyCrate?.id,
        stageTimer: nearbyCrate
          ? Math.min(1.2, Math.abs(nearbyCrate.x - worm.x) / 68 + 0.15)
          : shouldWalk
            ? spread ? 0.85 : rng.range(0.25, 0.55)
            : 0.28,
        walkDir: shouldWalk ? walkDirCandidate : 0,
        retreatDir: (-towardEnemy) as -1 | 1,
      };
    }

    const plan = this.plan;
    plan.stageTimer -= dt;

    // Wait calmly if worm is still airborne before walking or aiming
    if (!worm.grounded && plan.stage !== 'charging' && plan.stage !== 'done') {
      return cmd;
    }

    if (plan.stage === 'walking') {
      if (
        plan.walkDir !== 0 && worm.stamina > 4 &&
        (!plan.pickupId || crates.some(c => c.id === plan.pickupId && c.alive && (c.x - worm.x) * plan.walkDir > 0)) &&
        !mineAhead(worm, plan.walkDir, crates) &&
        moveSys.isDirectionSafeToWalk(terrain, worm, plan.walkDir, waterLevel)
      ) {
        if (plan.walkDir < 0) cmd.input.left = true;
        else if (plan.walkDir > 0) cmd.input.right = true;
      } else {
        plan.stageTimer = 0;
      }
      if (plan.stageTimer <= 0) {
        plan.stage = 'planning';
        plan.stageTimer = 0.2;
      }
      return cmd;
    }

    if (plan.stage === 'planning') {
      if (plan.stageTimer > 0) return cmd;
      const solved = shotSys.buildShotPlan({
        controller,
        worm,
        team,
        worms,
        terrain,
        wind: wind * getWeatherById(weather).windAmplifier,
        weather,
        waterLevel,
        rng,
        disallowTeleport: this.clickFailedCount > 0,
        surfaceZones,
        lastEnemyWeaponId,
        recentOwnWeapons: this.weaponHistory.get(team.id) ?? [],
      });
      Object.assign(plan, solved);
      if (solved.stage === 'aiming') this.rememberWeapon(team.id, solved.weaponId);
      // Human-like visible thinking & occasional weapon double-take before locking final weapon!
      if (solved.stage === 'aiming' && !solved.targetClickPoint) {
        // The "hesitation" preview is a different weapon of its own arsenal (never just mirrors yours)
        const previewPool = WEAPONS.filter(
          (w) =>
            w.id !== plan.weaponId &&
            w.id !== lastEnemyWeaponId &&
            w.baseDamage > 0 &&
            w.unlockTurn <= team.turnsTaken &&
            (team.ammo[w.id] === Infinity || (team.ammo[w.id] ?? 0) > 0),
        );
        const altPreview =
          previewPool.length > 0 && rng.chance(0.35)
            ? previewPool[Math.floor(rng.range(0, previewPool.length - 0.001))].id
            : plan.weaponId;
        plan.previewWeaponId = altPreview;
        plan.stage = 'thinking';
        plan.stageTimer = rng.range(0.32, 0.58);
        cmd.selectWeapon = altPreview;
        return cmd;
      }
      cmd.selectWeapon = plan.weaponId;
      if (plan.grenadeFuse) cmd.setGrenadeFuse = plan.grenadeFuse;
      if (plan.airstrikeDir) cmd.setAirstrikeDir = plan.airstrikeDir;
      return cmd;
    }

    if (plan.stage === 'thinking') {
      // Gently sweep aim toward target while hesitating like a human player
      if (worm.facing !== plan.desiredFacing) {
        if (plan.desiredFacing < 0) cmd.input.left = true;
        else cmd.input.right = true;
      } else {
        const diff = plan.desiredAimAngle + 0.14 - worm.aimAngle;
        if (Math.abs(diff) > 0.08) {
          if (diff > 0) cmd.input.up = true;
          else cmd.input.down = true;
        }
      }
      if (plan.stageTimer <= 0) {
        plan.stage = 'aiming';
        plan.stageTimer = 1.25;
        cmd.selectWeapon = plan.weaponId;
        if (plan.grenadeFuse) cmd.setGrenadeFuse = plan.grenadeFuse;
        if (plan.airstrikeDir) cmd.setAirstrikeDir = plan.airstrikeDir;
      }
      return cmd;
    }

    if (plan.stage === 'aiming') {
      // Face target (only while grounded)
      if (worm.facing !== plan.desiredFacing) {
        if (plan.desiredFacing < 0) cmd.input.left = true;
        else cmd.input.right = true;
        return cmd;
      }

      if (plan.targetClickPoint) {
        if (plan.stageTimer <= 0.85) {
          cmd.clickMapAt = plan.targetClickPoint;
          plan.stage = 'done';
        }
        return cmd;
      }

      const diff = plan.desiredAimAngle - worm.aimAngle;
      if (Math.abs(diff) > 0.04 && plan.stageTimer > 0) {
        if (diff > 0) cmd.input.up = true;
        else cmd.input.down = true;
        return cmd;
      }

      const weapon = getWeaponById(plan.weaponId);
      if (weapon.chargeable) {
        cmd.input.fireJustPressed = true;
        cmd.input.fireHeld = true;
        plan.stage = 'charging';
        plan.stageTimer = 2.0;
      } else {
        cmd.input.fireJustPressed = true;
        plan.stage = 'done';
      }
      return cmd;
    }

    if (plan.stage === 'charging') {
      if (isCharging && worm.chargeRatio < plan.desiredPower) {
        cmd.input.fireHeld = true;
      } else {
        cmd.input.fireJustReleased = true;
        plan.stage = 'done';
      }
      return cmd;
    }

    return cmd;
  }
}
