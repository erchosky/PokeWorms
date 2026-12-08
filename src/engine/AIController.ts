import { getHeldItemById } from '../data/heldItems';
import { getSkinById } from '../data/pokemonSkins';
import { getTypeEffectiveness } from '../data/typeChart';
import { getWeaponById, WEAPONS, WeaponId } from '../data/weapons';
import { getWeatherById, WeatherId } from '../data/weather';
import { CombatResolver } from './CombatResolver';
import { Physics } from './Physics';
import { PRNG } from './PRNG';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TERRAIN_ROCK, TerrainMask } from './TerrainMask';
import {
  ControllerType,
  CrateEntity,
  getAiDifficultyLevel,
  InputState,
  GRAVITY,
  TeamState,
  WORLD_WIDTH,
  WORM_HALF_H,
  WORM_HALF_W,
  WormEntity,
} from './types';

export type AiPersonality = 'aggressive' | 'cautious' | 'water_pusher' | 'tactician';

const AI_PERSONALITIES: readonly AiPersonality[] = [
  'aggressive',
  'cautious',
  'water_pusher',
  'tactician',
];

export function getAiPersonality(wormId: string): AiPersonality {
  let h = 0;
  for (let i = 0; i < wormId.length; i++) {
    h = (h * 31 + wormId.charCodeAt(i)) | 0;
  }
  return AI_PERSONALITIES[Math.abs(h) % AI_PERSONALITIES.length];
}

export interface AIPlan {
  weaponId: WeaponId;
  previewWeaponId?: WeaponId;
  personality?: AiPersonality;
  targetWormId: string;
  desiredFacing: 1 | -1;
  desiredAimAngle: number;
  desiredPower: number;
  targetClickPoint?: { x: number; y: number };
  airstrikeDir?: 1 | -1;
  grenadeFuse?: number;
  stage: 'walking' | 'planning' | 'thinking' | 'aiming' | 'charging' | 'done';
  stageTimer: number;
  walkDir: -1 | 0 | 1;
  retreatDir: -1 | 0 | 1;
}

export interface AIActionCommand {
  input: InputState;
  selectWeapon?: WeaponId;
  setGrenadeFuse?: number;
  setAirstrikeDir?: 1 | -1;
  clickMapAt?: { x: number; y: number };
}

function emptyInput(): InputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    fireHeld: false,
    fireJustPressed: false,
    fireJustReleased: false,
    jumpForward: false,
    jumpBack: false,
  };
}

export interface SerializedAIState {
  plan: AIPlan | null;
  plannedForWormId: string | null;
  plannedTurn: number;
  clickFailedCount: number;
  /** teamId -> weapons this CPU team chose recently (newest first). */
  weaponHistory?: Record<string, WeaponId[]>;
}

/** How many of its own recent picks a CPU team remembers to keep its arsenal varied. */
const WEAPON_MEMORY = 3;

export class AIController {
  private plan: AIPlan | null = null;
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
   * Checks whether stepping in `dir` has safe solid terrain ahead and won't drop into water/deep cliff.
   */
  private isDirectionSafeToWalk(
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
  private isDirectionSafeToJump(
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
        !this.isJumpArcSafe(
          terrain,
          worm,
          dir,
          waterLevel,
          155 * baseSpeed * zoneMod,
          -275 * jumpMult,
          skin.gravityMod,
          windAccel,
        )
      ) {
        return false;
      }
    }
    return true;
  }

  private isJumpArcSafe(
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
  updateRetreat(
    controller: ControllerType,
    worm: WormEntity,
    dt: number,
    terrain?: TerrainMask,
    waterLevel: number = 980,
    wind: number = 0,
    weather?: WeatherId,
  ): InputState {
    const input = emptyInput();
    const level = getAiDifficultyLevel(controller);
    if (!worm.grounded || level <= 1 || worm.stamina <= 4) return input;
    let dir: -1 | 0 | 1 = this.plan?.retreatDir ?? (-worm.facing as -1 | 1);
    if (dir === 0) return input;

    if (terrain) {
      if (!this.isDirectionSafeToWalk(terrain, worm, dir, waterLevel)) {
        // Try reversing away from cliff/water, otherwise stay put safely!
        const opp = (dir * -1) as -1 | 1;
        if (this.isDirectionSafeToWalk(terrain, worm, opp, waterLevel)) {
          dir = opp;
          if (this.plan) this.plan.retreatDir = opp;
        } else {
          if (this.plan) this.plan.retreatDir = 0;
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
      worm.facing === dir &&
      Math.abs(worm.vx) < 25 &&
      Math.floor((worm.walkCycle + dt) * 2) % 5 === 4 &&
      (!terrain || this.isDirectionSafeToJump(terrain, worm, dir, waterLevel, wind, weather))
    ) {
      input.jumpForward = true;
    }
    return input;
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
      // Check for safe nearby crate pickup (medkit, berry, ammo) before committing to walking toward enemy!
      let walkDirCandidate: -1 | 1 = towardEnemy;
      let forceCrateWalk = false;
      const nearbyCrate = crates.find(
        (c) =>
          c.alive &&
          c.kind !== 'mine' &&
          c.grounded &&
          Math.abs(c.x - worm.x) <= 135 &&
          Math.abs(c.y - worm.y) <= 45,
      );
      if (nearbyCrate) {
        const cDir: -1 | 1 = nearbyCrate.x >= worm.x ? 1 : -1;
        if (this.isDirectionSafeToWalk(terrain, worm, cDir, waterLevel)) {
          walkDirCandidate = cDir;
          forceCrateWalk = true;
        }
      }
      const canWalkSafely = this.isDirectionSafeToWalk(
        terrain,
        worm,
        walkDirCandidate,
        waterLevel,
      );
      const aiLevel = getAiDifficultyLevel(controller);
      const shouldWalk =
        (forceCrateWalk && aiLevel >= 2 && worm.stamina > 15) ||
        (aiLevel >= 2 && worm.stamina > 25 && canWalkSafely && rng.chance(0.28 + aiLevel * 0.1));
      this.plan = {
        weaponId: 'flamethrower',
        targetWormId: nearest?.id ?? worm.id,
        desiredFacing: towardEnemy,
        desiredAimAngle: 0.45,
        desiredPower: 0.55,
        stage: shouldWalk ? 'walking' : 'planning',
        stageTimer: forceCrateWalk
          ? Math.min(1.2, Math.abs((nearbyCrate?.x ?? worm.x) - worm.x) / 68 + 0.15)
          : shouldWalk
            ? rng.range(0.25, 0.55)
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
        plan.walkDir !== 0 &&
        this.isDirectionSafeToWalk(terrain, worm, plan.walkDir, waterLevel)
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
      const solved = this.buildShotPlan({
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

  private buildShotPlan(params: {
    controller: ControllerType;
    worm: WormEntity;
    team: TeamState;
    worms: readonly WormEntity[];
    terrain: TerrainMask;
    wind: number;
    weather?: WeatherId;
    waterLevel: number;
    rng: PRNG;
    disallowTeleport: boolean;
    surfaceZones?: SurfaceZoneManager;
    lastEnemyWeaponId?: WeaponId;
    recentOwnWeapons?: readonly WeaponId[];
  }): Partial<AIPlan> {
    const {
      lastEnemyWeaponId,
      recentOwnWeapons = [],
      controller,
      worm,
      team,
      worms,
      terrain,
      wind,
      weather,
      waterLevel,
      rng,
      disallowTeleport,
      surfaceZones,
    } = params;

    const enemies = worms.filter(
      (w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId,
    );
    const allies = worms.filter(
      (w) => w.alive && w.hp > 0 && w.teamId === worm.teamId && w.id !== worm.id,
    );

    if (enemies.length === 0) {
      return { stage: 'done', stageTimer: 0.2 };
    }

    const level = getAiDifficultyLevel(controller);
    const personality = getAiPersonality(worm.id);
    // Smooth difficulty progression from novice (Lv1) to champion (Lv5) with credible near-misses
    const angleSpreadByLevel = [0, 7.6, 5.4, 3.6, 2.2, 1.2];
    const powerSpreadByLevel = [0, 0.095, 0.072, 0.048, 0.028, 0.015];
    const angleSpreadDeg = angleSpreadByLevel[level] ?? 3.6;
    const powerSpread = powerSpreadByLevel[level] ?? 0.048;

    const availableWeapons = WEAPONS.filter(
      (w) =>
        w.unlockTurn <= team.turnsTaken &&
        (team.ammo[w.id] === Infinity || (team.ammo[w.id] ?? 0) > 0),
    );
    const hasWeapon = (id: WeaponId) => availableWeapons.some((w) => w.id === id);

    // -1) Defensive Abilities (Heal Pulse & Protect): cautious/tactician AI protects itself & allies!
    const hpRatio = worm.hp / Math.max(1, worm.maxHp);
    if (level >= 2 && hasWeapon('heal_pulse')) {
      const injuredNearbyAllies = allies.filter(
        (a) => a.hp < a.maxHp * 0.72 && Math.hypot(a.x - worm.x, a.y - worm.y) <= 165,
      ).length;
      const healDesire =
        personality === 'cautious' || personality === 'tactician' ? 0.65 : 0.35;
      if ((hpRatio <= 0.52 || injuredNearbyAllies >= 1) && rng.chance(healDesire)) {
        return {
          weaponId: 'heal_pulse',
          personality,
          targetWormId: worm.id,
          desiredFacing: worm.facing,
          desiredAimAngle: 0.3,
          desiredPower: 0.5,
          retreatDir: (-worm.facing) as -1 | 1,
          stage: 'aiming',
          stageTimer: 0.55,
        };
      }
    }
    if (level >= 2 && hasWeapon('protect') && !worm.shieldActive) {
      const shieldDesire =
        personality === 'cautious' ? 0.6 : personality === 'tactician' ? 0.42 : 0.18;
      if (hpRatio <= 0.44 && rng.chance(shieldDesire)) {
        return {
          weaponId: 'protect',
          personality,
          targetWormId: worm.id,
          desiredFacing: worm.facing,
          desiredAimAngle: 0.3,
          desiredPower: 0.5,
          retreatDir: (-worm.facing) as -1 | 1,
          stage: 'aiming',
          stageTimer: 0.5,
        };
      }
    }

    // 0) Weather synergy (Lv3+): cast Rain Dance or Sunny Day when team elements benefit strongly
    if (level >= 3 && weather !== 'rain' && hasWeapon('rain_dance')) {
      const waterAllies = worms.filter(
        (w) => w.alive && w.teamId === worm.teamId && (w.type === 'water' || w.type === 'electric'),
      ).length;
      const fireEnemies = enemies.filter((e) => e.type === 'fire').length;
      if ((waterAllies >= 2 || (waterAllies >= 1 && fireEnemies >= 1)) && rng.chance(0.28)) {
        return {
          weaponId: 'rain_dance',
          targetWormId: enemies[0].id,
          desiredFacing: worm.facing,
          desiredAimAngle: 0.5,
          desiredPower: 0.5,
          retreatDir: (-worm.facing) as -1 | 1,
          stage: 'aiming',
          stageTimer: 0.55,
        };
      }
    }
    if (level >= 3 && weather !== 'sun' && hasWeapon('sunny_day')) {
      const fireGrassAllies = worms.filter(
        (w) => w.alive && w.teamId === worm.teamId && (w.type === 'fire' || w.type === 'grass'),
      ).length;
      const waterEnemies = enemies.filter((e) => e.type === 'water').length;
      if ((fireGrassAllies >= 2 || (fireGrassAllies >= 1 && waterEnemies >= 1)) && rng.chance(0.28)) {
        return {
          weaponId: 'sunny_day',
          targetWormId: enemies[0].id,
          desiredFacing: worm.facing,
          desiredAimAngle: 0.5,
          desiredPower: 0.5,
          retreatDir: (-worm.facing) as -1 | 1,
          stage: 'aiming',
          stageTimer: 0.55,
        };
      }
    }

    // 1) Melee Iron Tail if an enemy is within reach AND clear line of sight
    for (const enemy of enemies) {
      const dx = enemy.x - worm.x;
      const dy = enemy.y - worm.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 44 && hasWeapon('iron_tail')) {
        const blocked =
          dist > 8 &&
          terrain.raycast(worm.x, worm.y - 2, dx / dist, dy / dist, dist - 6, 2) !==
            null;
        if (!blocked) {
          const facing: 1 | -1 = dx >= 0 ? 1 : -1;
          const localAngle = Math.max(-0.8, Math.min(0.8, -Math.atan2(dy, Math.abs(dx))));
          return {
            weaponId: 'iron_tail',
            targetWormId: enemy.id,
            desiredFacing: facing,
            desiredAimAngle: localAngle + 0.2,
            desiredPower: 1,
            retreatDir: (-facing) as -1 | 1,
            stage: 'aiming',
            stageTimer: 1.0,
          };
        }
      }
    }

    // 1b) Hyper Beam (Lv3+): fire directly when an enemy is in clean horizontal line of sight (< 410px)
    if (level >= 3 && hasWeapon('hyper_beam')) {
      for (const enemy of enemies) {
        const dx = enemy.x - worm.x;
        const dy = enemy.y - worm.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= 95 && dist <= 415 && Math.abs(dy) < dist * 0.55) {
          const facing: 1 | -1 = dx >= 0 ? 1 : -1;
          const localAngle = Math.max(-Math.PI * 0.44, Math.min(Math.PI * 0.44, -Math.atan2(dy, Math.abs(dx))));
          const blockedByRock = terrain.raycast(worm.x, worm.y - 4, dx / dist, dy / dist, dist - 12, 4);
          const allyInLine = allies.some(
            (a) => Math.hypot(a.x - worm.x, a.y - worm.y) < dist && Math.abs((a.y - worm.y) * dx - (a.x - worm.x) * dy) / dist < 34,
          );
          if (!allyInLine && (!blockedByRock || enemy.hp <= 55) && rng.chance(0.55)) {
            return {
              weaponId: 'hyper_beam',
              targetWormId: enemy.id,
              desiredFacing: facing,
              desiredAimAngle: localAngle,
              desiredPower: 1,
              retreatDir: (-facing) as -1 | 1,
              stage: 'aiming',
              stageTimer: 1.1,
            };
          }
        }
      }
    }

    // 1c) Rolling Voltorb (Lv2+): release toward a grounded enemy on flat/downhill slope within 90-260px
    if (level >= 2 && hasWeapon('rolling_voltorb')) {
      for (const enemy of enemies) {
        const dx = enemy.x - worm.x;
        const dy = enemy.y - worm.y;
        const dist = Math.hypot(dx, dy);
        const dir: 1 | -1 = dx >= 0 ? 1 : -1;
        if (
          dist >= 90 &&
          dist <= 260 &&
          dy >= -25 &&
          dy <= 140 &&
          this.isDirectionSafeToWalk(terrain, worm, dir, waterLevel) &&
          rng.chance(0.32)
        ) {
          return {
            weaponId: 'rolling_voltorb',
            targetWormId: enemy.id,
            desiredFacing: dir,
            desiredAimAngle: 0.15,
            desiredPower: 0.5,
            retreatDir: (-dir) as -1 | 1,
            stage: 'aiming',
            stageTimer: 0.9,
          };
        }
      }
    }

    // 1d) Thunder airstrike (Lv3+) when 2+ enemies are bunched up: hits them all from above
    if (level >= 3 && hasWeapon('thunder') && !disallowTeleport && enemies.length >= 2) {
      let best: { x: number; y: number; count: number; hp: number } | null = null;
      for (const e of enemies) {
        const group = enemies.filter((o) => Math.abs(o.x - e.x) <= 95 && Math.abs(o.y - e.y) <= 120);
        const allyNear = allies.some((a) => Math.abs(a.x - e.x) <= 110) || Math.abs(worm.x - e.x) <= 110;
        if (group.length >= 2 && !allyNear) {
          const cx = group.reduce((acc, o) => acc + o.x, 0) / group.length;
          const hp = group.reduce((acc, o) => acc + o.hp, 0);
          if (!best || group.length > best.count || (group.length === best.count && hp < best.hp)) {
            best = { x: cx, y: e.y, count: group.length, hp };
          }
        }
      }
      if (best && rng.chance(personality === 'tactician' ? 0.75 : 0.5)) {
        const dir: 1 | -1 = best.x >= worm.x ? 1 : -1;
        return {
          weaponId: 'thunder',
          personality,
          targetWormId: enemies[0].id,
          desiredFacing: dir,
          desiredAimAngle: 0,
          desiredPower: 0.5,
          targetClickPoint: { x: best.x + rng.range(-angleSpreadDeg, angleSpreadDeg), y: best.y },
          airstrikeDir: dir,
          retreatDir: (-dir) as -1 | 1,
          stage: 'aiming',
          stageTimer: 1.0,
        };
      }
    }

    // 2) Evaluate ballistic shots from CURRENT exact worm position
    const ballisticCandidates: WeaponId[] = (
      level <= 1
        ? (['flamethrower', 'seed_bomb', 'hydro_pump', 'sludge_bomb'] as WeaponId[])
        : level === 2
          ? (['flamethrower', 'seed_bomb', 'hydro_pump', 'shadow_ball', 'sludge_bomb', 'draco_meteor'] as WeaponId[])
          : ([
              'flamethrower',
              'hydro_pump',
              'shadow_ball',
              'seed_bomb',
              'sludge_bomb',
              'draco_meteor',
              'super_pokeball',
            ] as WeaponId[])
    ).filter(hasWeapon);

    interface BestShot {
      score: number;
      weaponId: WeaponId;
      enemy: WormEntity;
      facing: 1 | -1;
      localAngle: number;
      power: number;
      grenadeFuse?: number;
    }

    let bestShot: BestShot | null = null;
    let runnerUp: BestShot | null = null;
    // Sort enemies by proximity, low HP, and GRUDGE/REVENGE preference (AI remembers who hurt it!)
    const prioritizedEnemies = [...enemies]
      .sort((a, b) => {
        const revengeA =
          a.id === worm.grudgeTargetWormId || a.id === worm.lastDamagedByWormId ? -180000 : 0;
        const revengeB =
          b.id === worm.grudgeTargetWormId || b.id === worm.lastDamagedByWormId ? -180000 : 0;
        const da = (a.x - worm.x) ** 2 + (a.y - worm.y) ** 2 + revengeA;
        const db = (b.x - worm.x) ** 2 + (b.y - worm.y) ** 2 + revengeB;
        return da + a.hp * 2200 - (db + b.hp * 2200);
      })
      .slice(0, 3);

    for (const enemy of prioritizedEnemies) {
      // Early-out across enemies once we already have a lethal or super-high-value shot
      if (bestShot && bestShot.score >= 120) break;
      const dxE = enemy.x - worm.x;
      const dyE = enemy.y - worm.y;
      const dist = Math.hypot(dxE, dyE);
      const nearEdge =
        enemy.y > waterLevel - 170 ||
        !terrain.isSolid(enemy.x + 55, enemy.y + 60) ||
        !terrain.isSolid(enemy.x - 55, enemy.y + 60);

      let nearbyEnemies = 0;
      for (const other of enemies) {
        if (other.id === enemy.id) continue;
        const odx = other.x - enemy.x;
        const ody = other.y - enemy.y;
        if (odx * odx + ody * ody < 75 * 75) nearbyEnemies++;
      }

      // Rank candidate weapons by expected effectiveness so best weapons are tried first (faster early-out!)
      const sortedWeapons =
        ballisticCandidates.length > 5
          ? [...ballisticCandidates]
              .sort((wa, wb) => {
                const da = getWeaponById(wa);
                const db = getWeaponById(wb);
                const ea = da.baseDamage * getTypeEffectiveness(da.type, enemy.type).multiplier;
                const eb = db.baseDamage * getTypeEffectiveness(db.type, enemy.type).multiplier;
                return eb - ea;
              })
              .slice(0, 5)
          : ballisticCandidates;

      for (const weaponId of sortedWeapons) {
        const wDef = getWeaponById(weaponId);
        if (weaponId === 'super_pokeball' && enemies.length === 1 && enemy.hp < 35) {
          continue;
        }
        // Early-out pruning: skip short-range grenades for very distant targets
        if (wDef.maxSpeed && dist > wDef.maxSpeed * 1.95 && wDef.affectedByWind === 0) {
          continue;
        }
        const eff = getTypeEffectiveness(wDef.type, enemy.type);
        // Prune clearly dominated low-effectiveness ammo weapons when a great shot is already found
        if (bestShot && bestShot.score > 48 && eff.multiplier < 1.0 && wDef.initialAmmo !== Infinity) {
          continue;
        }
        const solved = this.solveBallisticShot({
          originX: worm.x,
          originY: worm.y - 4,
          targetX: enemy.x,
          targetY: enemy.y,
          weaponId,
          wind,
          waterLevel,
          terrain,
          allies,
        });
        if (!solved) continue;

        const weatherMod = getWeatherById(weather).typeDamageMods[wDef.type] ?? 1.0;
        let score =
          wDef.baseDamage * eff.multiplier * weatherMod * (1 + nearbyEnemies * 0.65) -
          solved.missDist * 0.9;
        if (wDef.baseDamage * eff.multiplier * weatherMod >= enemy.hp) score += 48;
        if (enemy.id === worm.grudgeTargetWormId || enemy.id === worm.lastDamagedByWormId) {
          score += 18;
        }
        // Push-to-water tactical bonus (amplified for water_pusher personality!)
        if (nearEdge && (weaponId === 'hydro_pump' || wDef.knockback >= 1.4)) {
          score += personality === 'water_pusher' ? 72 : 44;
        }
        // Personality preferences
        if (personality === 'aggressive' && wDef.baseDamage >= 45) {
          score += 18;
        } else if (personality === 'cautious' && dist < 175 && wDef.blastRadius >= 42) {
          score -= 22;
        } else if (personality === 'tactician' && eff.multiplier >= 1.5) {
          score += 20;
        }
        // Elemental zone combo synergy bonus
        if (surfaceZones) {
          const enemyZones = surfaceZones.zones.filter(
            (z) => Math.hypot(z.x - enemy.x, z.y - enemy.y) <= z.radius + 44,
          );
          for (const z of enemyZones) {
            if (wDef.type === 'fire' && (z.kind === 'toxic' || z.kind === 'bush')) score += 34;
            if (wDef.type === 'electric' && z.kind === 'water') score += 32;
            if (wDef.type === 'water' && z.kind === 'fire') score += 26;
          }
        }
        if (dist < 130 && wDef.blastRadius > 55) score -= 60;
        const lethal = wDef.baseDamage * eff.multiplier * weatherMod >= enemy.hp;
        if (wDef.initialAmmo !== Infinity && eff.multiplier <= 1.0 && nearbyEnemies === 0 && !lethal) {
          score -= 8;
        }
        // Smarter type play from Lv3: lean on super-effective weapons, avoid resisted ones
        if (level >= 3) {
          if (eff.multiplier >= 1.5) score += 14;
          else if (eff.multiplier < 1) score -= 12;
        }
        // Variety: don't just copy the weapon the enemy used last turn, nor spam its own last pick
        if (!lethal) {
          if (weaponId === lastEnemyWeaponId) score -= 16;
          if (recentOwnWeapons[0] === weaponId) score -= 12;
          else if (recentOwnWeapons.includes(weaponId)) score -= 5;
        }

        if (!bestShot || score > bestShot.score) {
          if (bestShot && bestShot.weaponId !== weaponId) runnerUp = bestShot;
          bestShot = {
            score,
            weaponId,
            enemy,
            facing: solved.facing,
            localAngle: solved.localAngle,
            power: solved.power,
            grenadeFuse: wDef.configurableFuse ? solved.fuse : undefined,
          };
        } else if (weaponId !== bestShot.weaponId && (!runnerUp || score > runnerUp.score)) {
          runnerUp = {
            score,
            weaponId,
            enemy,
            facing: solved.facing,
            localAngle: solved.localAngle,
            power: solved.power,
            grenadeFuse: wDef.configurableFuse ? solved.fuse : undefined,
          };
        }
      }
    }

    // Two almost equally good options: sometimes take the other one (less predictable, never worse)
    if (
      bestShot &&
      runnerUp &&
      level <= 4 &&
      bestShot.score < 120 &&
      runnerUp.score >= bestShot.score * 0.9 &&
      rng.chance(0.3)
    ) {
      bestShot = runnerUp;
    }

    // 3) Anti-stupidity crater escape
    if (!bestShot || bestShot.score < 12) {
      const target = [...enemies].sort((a, b) => a.hp - b.hp)[0];

      if (hasWeapon('thunder') && !disallowTeleport) {
        const dir: 1 | -1 = target.x >= worm.x ? 1 : -1;
        return {
          weaponId: 'thunder',
          targetWormId: target.id,
          desiredFacing: dir,
          desiredAimAngle: 0,
          desiredPower: 0.5,
          targetClickPoint: {
            x: target.x + rng.range(-angleSpreadDeg * 2, angleSpreadDeg * 2),
            y: target.y,
          },
          airstrikeDir: dir,
          retreatDir: (-dir) as -1 | 1,
          stage: 'aiming',
          stageTimer: 1.0,
        };
      }

      if (hasWeapon('teleport') && !disallowTeleport) {
        const safePoint = this.findTeleportSpot(terrain, target, waterLevel);
        if (safePoint) {
          const facing: 1 | -1 = target.x >= worm.x ? 1 : -1;
          return {
            weaponId: 'teleport',
            targetWormId: target.id,
            desiredFacing: facing,
            desiredAimAngle: 0,
            desiredPower: 0.5,
            targetClickPoint: safePoint,
            retreatDir: (-facing) as -1 | 1,
            stage: 'aiming',
            stageTimer: 1.0,
          };
        }
      }

      if (hasWeapon('vine_whip') && level >= 3 && worm.y > waterLevel - 260 && rng.chance(0.45)) {
        const dir: 1 | -1 = target.x >= worm.x ? 1 : -1;
        // Only grapple if there is solid overhead anchor AND solid landing ground below (never swing into water!)
        const ropeWorldAngle = dir === 1 ? -1.05 : Math.PI + 1.05;
        const rdx = Math.cos(ropeWorldAngle);
        const rdy = Math.sin(ropeWorldAngle);
        const anchorHit = terrain.raycast(worm.x, worm.y - 8, rdx, rdy, 210, 4);
        const landingSafe =
          anchorHit !== null &&
          anchorHit.y < worm.y - 36 &&
          this.isDirectionSafeToWalk(terrain, worm, dir, waterLevel);
        if (landingSafe) {
          return {
            weaponId: 'vine_whip',
            targetWormId: target.id,
            desiredFacing: dir,
            desiredAimAngle: 1.05,
            desiredPower: 1,
            retreatDir: dir,
            stage: 'aiming',
            stageTimer: 0.75,
          };
        }
      }

      if (hasWeapon('dig') && worm.y < waterLevel - 75) {
        const dir: 1 | -1 = target.x >= worm.x ? 1 : -1;
        // Only dig if digging gently upward into solid terrain (never dig out into open air over water!)
        const probeX = worm.x + dir * 24;
        const probeY = worm.y - 6;
        const exitX = worm.x + dir * 95;
        const exitSurf = terrain.findSurfaceY(exitX, Math.max(20, worm.y - 60), waterLevel + 8);
        if (
          terrain.isSolid(probeX, probeY) &&
          exitSurf !== null &&
          exitSurf < waterLevel - 34
        ) {
          return {
            weaponId: 'dig',
            targetWormId: target.id,
            desiredFacing: dir,
            desiredAimAngle: 0.35,
            desiredPower: 1,
            retreatDir: dir,
            stage: 'aiming',
            stageTimer: 1.0,
          };
        }
      }

      const facing: 1 | -1 = target.x >= worm.x ? 1 : -1;
      // Avoid lobbing a grenade straight into a low ceiling above the worm
      const hasOverheadCeiling = terrain.raycast(worm.x, worm.y - 10, facing * 0.4, -0.92, 68, 4) !== null;
      return {
        weaponId: hasOverheadCeiling ? 'flamethrower' : 'seed_bomb',
        targetWormId: target.id,
        desiredFacing: facing,
        // Last-resort lob: thrown long & flatter so it never lands (and rolls back) at our own feet
        desiredAimAngle: hasOverheadCeiling ? 0.35 : 0.95,
        desiredPower: hasOverheadCeiling ? 0.8 : 0.92,
        grenadeFuse: hasOverheadCeiling ? undefined : 3,
        retreatDir: (-facing) as -1 | 1,
        stage: 'aiming',
        stageTimer: 1.0,
      };
    }

    // Credible near-miss error: never aim backwards into own face at low difficulty!
    const safeAngleMin = bestShot.localAngle > 0.15 ? -0.15 : -Math.PI * 0.44;
    const angleErrRad = ((rng.range(-1, 1) * angleSpreadDeg) * Math.PI) / 180;
    const powerErr = rng.range(-1, 1) * powerSpread;
    const clampedAngle = Math.max(
      safeAngleMin,
      Math.min(Math.PI * 0.46, bestShot.localAngle + angleErrRad),
    );
    const clampedPower = Math.max(0.24, Math.min(0.98, bestShot.power + powerErr));

    return {
      weaponId: bestShot.weaponId,
      personality,
      targetWormId: bestShot.enemy.id,
      desiredFacing: bestShot.facing,
      desiredAimAngle: clampedAngle,
      desiredPower: clampedPower,
      grenadeFuse: bestShot.grenadeFuse,
      retreatDir: (-bestShot.facing) as -1 | 1,
      stage: 'aiming',
      stageTimer: 1.35,
    };
  }

  /**
   * Simulates candidate trajectories at the exact FIXED_DT = 1/60s physics step,
   * checking both terrain and allies along the full flight path.
   */
  private solveBallisticShot(params: {
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
    weaponId: WeaponId;
    wind: number;
    waterLevel: number;
    terrain: TerrainMask;
    allies: readonly WormEntity[];
  }): {
    facing: 1 | -1;
    localAngle: number;
    power: number;
    missDist: number;
    fuse: number;
  } | null {
    const { originX, originY, targetX, targetY, weaponId, wind, waterLevel, terrain, allies } =
      params;
    const wDef = getWeaponById(weaponId);
    const facing: 1 | -1 = targetX >= originX ? 1 : -1;
    const minSpeed = wDef.minSpeed ?? 220;
    const maxSpeed = wDef.maxSpeed ?? 850;
    const { ax, ay } = Physics.computeBallisticAccel(
      wind,
      wDef.affectedByWind,
      wDef.gravityScale ?? 1.0,
    );

    const angles =
      weaponId === 'shadow_ball'
        ? [-0.3, -0.1, 0.05, 0.2, 0.4, 0.65]
        : [0.15, 0.35, 0.55, 0.78, 1.02, 1.25];
    const powers = [0.3, 0.48, 0.66, 0.84, 0.96];

    let best: {
      facing: 1 | -1;
      localAngle: number;
      power: number;
      missDist: number;
      fuse: number;
    } | null = null;

    // Coarser simulation step (1/20s) + early-out on direct hit keeps AI planning well under ~1.2ms!
    const simDt = 1 / 20;
    const maxSimTime = wDef.defaultFuse ? Math.min(3.4, wDef.defaultFuse) : 3.0;
    const allyFlightRadiusSq = 18 * 18;
    const targetHitRadiusSq = 22 * 22;
    const allyBlastRadiusSq = (wDef.blastRadius + 16) * (wDef.blastRadius + 16);
    const maxMissDist = wDef.blastRadius + 42;
    const maxMissDistSq = maxMissDist * maxMissDist;

    for (const localAngle of angles) {
      if (best && best.missDist < 14) break;
      const worldAngle = facing === 1 ? -localAngle : Math.PI + localAngle;
      const cosA = Math.cos(worldAngle);
      const sinA = Math.sin(worldAngle);

      for (const power of powers) {
        if (best && best.missDist < 14) break;
        const speed = minSpeed + (maxSpeed - minSpeed) * power;
        let x = originX + cosA * 18;
        let y = originY + sinA * 18;
        let vx = cosA * speed;
        let vy = sinA * speed;

        let hitTooClose = false;
        let hitAlly = false;
        let impactX = x;
        let impactY = y;
        let impactTime = maxSimTime;
        let pierceLeft = wDef.piercePx ?? 0;

        for (let t = simDt; t <= maxSimTime; t += simDt) {
          vx += ax * simDt;
          vy += ay * simDt;
          const nx = x + vx * simDt;
          const ny = y + vy * simDt;

          if (nx < 0 || nx > WORLD_WIDTH || ny < -2800 || ny >= waterLevel + 4) {
            impactX = nx;
            impactY = ny;
            impactTime = t;
            break;
          }

          // Check allies along flight trajectory to avoid friendly fire (squared dist!)
          for (let a = 0; a < allies.length; a++) {
            const adx = nx - allies[a].x;
            const ady = ny - allies[a].y;
            if (adx * adx + ady * ady < allyFlightRadiusSq) {
              hitAlly = true;
              break;
            }
          }
          if (hitAlly) break;

          const tdx = nx - targetX;
          const tdy = ny - targetY;
          if (tdx * tdx + tdy * tdy < targetHitRadiusSq) {
            impactX = nx;
            impactY = ny;
            impactTime = t;
            break;
          }

          // Check midpoint + endpoint against terrain so fast shots never tunnel through thin walls!
          const mx = (x + nx) * 0.5;
          const my = (y + ny) * 0.5;
          const hitMid = terrain.isSolid(mx, my);
          const hitEnd = !hitMid && terrain.isSolid(nx, ny);
          if (hitMid || hitEnd) {
            const hx = hitMid ? mx : nx;
            const hy = hitMid ? my : ny;
            if (pierceLeft > 0 && terrain.get(hx, hy) !== TERRAIN_ROCK) {
              pierceLeft -= Math.hypot(nx - x, ny - y);
              x = nx;
              y = ny;
              continue;
            }
            if (wDef.restitution && wDef.restitution > 0) {
              const { nx: snx, ny: sny } = terrain.getSurfaceNormal(hx, hy, 2);
              const dot = vx * snx + vy * sny;
              if (dot < 0) {
                vx = (vx - (1 + wDef.restitution) * dot * snx) * 0.85;
                vy = (vy - (1 + wDef.restitution) * dot * sny) * 0.85;
              }
              x = hx + snx * 2;
              y = hy + sny * 2;
              continue;
            }
            impactX = hx;
            impactY = hy;
            impactTime = hitMid ? t - simDt * 0.5 : t;
            if (impactTime < 0.25) {
              const odx = hx - originX;
              const ody = hy - originY;
              if (odx * odx + ody * ody < 75 * 75) {
                hitTooClose = true;
              }
            }
            break;
          }

          x = nx;
          y = ny;
          impactX = x;
          impactY = y;
        }

        if (hitTooClose || hitAlly) continue;

        // Reject any shot (including bouncing grenades!) that detonates within self-blast radius
        const selfSafeDist = Math.max(76, wDef.blastRadius + 24);
        const sdx = impactX - originX;
        const sdy = impactY - originY;
        if (sdx * sdx + sdy * sdy < selfSafeDist * selfSafeDist) continue;
        // Never blow up our own footing: a blast just below/beside our feet collapses the ledge
        // we stand on and drops us into the water during the retreat.
        if (sdy > 0 && sdy < 240 && Math.abs(sdx) < wDef.blastRadius + 70) continue;

        for (let a = 0; a < allies.length; a++) {
          const adx = impactX - allies[a].x;
          const ady = impactY - allies[a].y;
          if (adx * adx + ady * ady < allyBlastRadiusSq) {
            hitAlly = true;
            break;
          }
        }
        if (hitAlly) continue;

        const mdx = impactX - targetX;
        const mdy = impactY - targetY;
        const missDistSq = mdx * mdx + mdy * mdy;
        if (missDistSq < maxMissDistSq) {
          const missDist = Math.sqrt(missDistSq);
          const fuse = Math.max(1, Math.min(5, Math.ceil(impactTime)));
          if (!best || missDist < best.missDist) {
            best = { facing, localAngle, power, missDist, fuse };
          }
        }
      }
    }

    return best;
  }

  private findTeleportSpot(
    terrain: TerrainMask,
    target: WormEntity,
    waterLevel: number,
  ): { x: number; y: number } | null {
    for (let offset = 150; offset <= 420; offset += 60) {
      for (const dir of [-1, 1]) {
        const cx = Math.max(160, Math.min(WORLD_WIDTH - 160, target.x + dir * offset));
        const openY = terrain.findOpenDropY(cx, waterLevel - 50);
        const surfY = openY !== null ? terrain.findSurfaceY(cx, openY, waterLevel - 40) : null;
        if (surfY !== null) {
          const wy = surfY - 22;
          if (terrain.isAreaClear(cx, wy, 14, 18)) {
            return { x: cx, y: wy };
          }
        }
      }
    }
    return null;
  }
}
