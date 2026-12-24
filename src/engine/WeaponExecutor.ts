import { isPerfectPower } from './charge';
import { beamReach } from './beamPath';
import { getWeaponById, WeaponId } from '../data/weapons';
import { getSignatureKindForSkin } from '../data/signatureMoves';
import { getWeatherById, WeatherId } from '../data/weather';
import { CombatResolver, BlastHitResult } from './CombatResolver';
import { Physics } from './Physics';
import { PRNG } from './PRNG';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TERRAIN_ROCK, TerrainMask } from './TerrainMask';
import {
  EngineEvent,
  HyperBeamState,
  ProjectileEntity,
  TeamState,
  WORLD_WIDTH,
  WORM_HALF_H,
  WORM_HALF_W,
  WormEntity,
} from './types';

export interface PendingLightningStrike {
  delay: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerWormId: string;
  ownerTeamId: string;
  blastRadius: number;
}

export interface WeaponHostContext {
  terrain: TerrainMask;
  worms: WormEntity[];
  projectiles: ProjectileEntity[];
  pendingLightnings: PendingLightningStrike[];
  waterLevel: number;
  rng: PRNG;
  nextId: (prefix: string) => string;
  getHyperBeam: () => HyperBeamState | null;
  setHyperBeam: (beam: HyperBeamState | null) => void;
  setLastShotNoRetreat: (noRetreat: boolean) => void;
  beginAction: () => void;
  emitEvent: (ev: EngineEvent) => void;
  emitFloatingText: (x: number, y: number, text: string, color: string, scale?: number) => void;
  onTerrainCarved: (cx: number, cy: number, radius: number, isFire?: boolean) => void;
  onTerrainBeamCarved: (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    isFire?: boolean,
    /** Dig only: the per-tick segments [x0, y0, x1, y1, ...] this op stands for (see digSegPath). */
    path?: readonly number[],
  ) => void;
  onTerrainSupportCheck?: (cx: number, cy: number, radius: number) => void;
  onTerrainGirderStamped?: (cx: number, cy: number, angleRad: number) => void;
  /**
   * Every weapon that spends the turn reports here, before its damage lands: it feeds the shot
   * counters, the Life Orb recoil, story shot limits and which weapon a hit is credited to.
   */
  onWeaponFired?: (weaponId: WeaponId, worm: WormEntity, team: TeamState, power: number) => void;
  /** Tools that don't spend the turn (Vine Whip): counted as used, but not as a shot. */
  onToolUsed?: (weaponId: WeaponId, team: TeamState) => void;
  /** Story mode: a melee swing also hits cages / effigies / sprouts in reach. */
  onMeleeStrike?: (x: number, y: number, radius: number, damage: number) => void;
  recordTerrainDestroyed: (teamId: string | undefined, px: number) => void;
  applyHitToWorm: (
    hit: BlastHitResult,
    attacker: WormEntity | undefined,
    attackerTeamId: string | undefined,
    attackType?: ProjectileEntity['type'],
  ) => void;
  triggerExplosion: (params: {
    cx: number;
    cy: number;
    blastRadius: number;
    baseDamage: number;
    weaponKnockback: number;
    attackType: ProjectileEntity['type'] | 'neutral_mine';
    weaponId: WeaponId | 'mine';
    attacker?: WormEntity;
    attackerTeamId?: string;
    destroysTerrain: boolean;
    statusEffect?: ProjectileEntity['statusEffect'];
    excludeWormIds?: Set<string>;
  }) => void;
  triggerShake: (intensity: number, duration?: number) => void;
  followCamera: (x: number, y: number, force?: boolean) => void;
  pushLog: (msg: string) => void;
  emitHudSnapshot: () => void;
  getWind?: () => number;
  getWeather?: () => WeatherId;
  surfaceZones?: SurfaceZoneManager;
  onWeatherCast?: (weather: WeatherId, caster: WormEntity, team: TeamState) => void;
  recordLastShot?: (
    worm: WormEntity,
    team: TeamState,
    weaponId: WeaponId,
    points: { x: number; y: number }[],
    impactX: number,
    impactY: number,
    aimAngle?: number,
    facing?: 1 | -1,
    power?: number,
  ) => void;
}

export class WeaponExecutor {
  private digTickTimer: number = 0;
  private digVisualTimer: number = 0;
  private digSegStartX: number = 0;
  private digSegStartY: number = 0;
  private digHasPendingVisual: boolean = false;
  /**
   * The per-tick dig carves since the last terrain op. Rounded per-tick endpoints are not exactly
   * collinear, so their union differs from the op's straight segment by 1 px slivers: online
   * clients replay these exact segments instead.
   */
  private digSegPath: number[] = [];
  private digRadius: number = 18;

  static getAimVector(worm: WormEntity): {
    dirX: number;
    dirY: number;
    worldAngle: number;
  } {
    const worldAngle =
      worm.facing === 1 ? -worm.aimAngle : Math.PI + worm.aimAngle;
    return {
      dirX: Math.cos(worldAngle),
      dirY: Math.sin(worldAngle),
      worldAngle,
    };
  }

  static hasAmmo(team: TeamState, weaponId: WeaponId): boolean {
    const cur = team.ammo[weaponId] ?? 0;
    return cur === Infinity || cur > 0;
  }

  static consumeAmmo(team: TeamState, weaponId: WeaponId): void {
    const cur = team.ammo[weaponId];
    if (cur !== Infinity && cur > 0) {
      team.ammo[weaponId] = cur - 1;
      if (team.ammo[weaponId] <= 0 && weaponId === 'vine_whip') {
        team.selectedWeapon = 'flamethrower';
      }
    }
  }

  /** Build a detached projectile. Practice can step it without spending ammo or advancing IDs. */
  static createChargedProjectile(worm: WormEntity, team: TeamState, safePower: number, id: string): ProjectileEntity {
    const weapon = getWeaponById(team.selectedWeapon);
    const { dirX, dirY, worldAngle } = WeaponExecutor.getAimVector(worm);
    const minSpeed = weapon.minSpeed ?? 220;
    const maxSpeed = weapon.maxSpeed ?? 860;
    // Perfect Shot window: 0.72..0.82 gives +15% damage & +6% crisp velocity
    const isPerfectShot = isPerfectPower(safePower);
    const speed = (minSpeed + (maxSpeed - minSpeed) * safePower) * (isPerfectShot ? 1.06 : 1);
    const muzzleX = worm.x + dirX * 18;
    const muzzleY = worm.y - 4 + dirY * 18;

    const effRadius = CombatResolver.getEffectiveBlastRadius(
      worm,
      weapon.id,
      weapon.blastRadius,
    );

    let kind: ProjectileEntity['kind'] = 'standard';
    if (weapon.id === 'seed_bomb') kind = 'grenade';
    else if (weapon.id === 'sludge_bomb') kind = 'sticky';
    else if (weapon.id === 'shadow_ball') kind = 'piercing';
    else if (weapon.id === 'draco_meteor') kind = 'cluster_parent';
    else if (weapon.id === 'super_pokeball') kind = 'holy';

    const fuse = weapon.configurableFuse
      ? team.grenadeFuse
      : weapon.defaultFuse ?? 0;

    return {
      id,
      weaponId: weapon.id,
      kind,
      ownerWormId: worm.id,
      ownerTeamId: team.id,
      type: weapon.type,
      x: muzzleX,
      y: muzzleY,
      prevX: muzzleX,
      prevY: muzzleY,
      vx: dirX * speed,
      vy: dirY * speed,
      radius: weapon.id === 'super_pokeball' ? 10 : 7,
      age: 0,
      fuse,
      restitution: weapon.restitution ?? 0,
      // Ojo de Halcón (artillery signature): this turn's shot ignores the wind
      affectedByWind: worm.signatureArmed && getSignatureKindForSkin(worm.skinId) === 'hawk_eye' ? 0 : weapon.affectedByWind,
      gravityScale: weapon.gravityScale ?? 1.0,
      baseDamage: isPerfectShot ? Math.round(weapon.baseDamage * 1.15) : weapon.baseDamage,
      blastRadius: effRadius,
      knockback: weapon.knockback,
      destroysTerrain: weapon.destroysTerrain,
      stuck: false,
      pierceRemaining: weapon.piercePx ?? 0,
      inTerrain: false,
      holyCountdown: weapon.holyDelay,
      statusEffect: weapon.statusEffect,
      rotation: worldAngle,
      trailTimer: 0,
      alive: true,
      originX: muzzleX,
      originY: muzzleY,
      bounces: 0,
      perfectShot: isPerfectShot,
    };
  }

  fireChargedWeapon(
    host: WeaponHostContext,
    worm: WormEntity,
    team: TeamState,
    power: number,
  ): boolean {
    const weapon = getWeaponById(team.selectedWeapon);
    if (!WeaponExecutor.hasAmmo(team, weapon.id)) return false;

    const safePower = Number.isFinite(power) ? Math.max(0.05, Math.min(1, power)) : 0.5;
    if (!Number.isFinite(worm.aimAngle)) worm.aimAngle = 0.35;

    WeaponExecutor.consumeAmmo(team, weapon.id);
    host.setLastShotNoRetreat(Boolean(weapon.noRetreat));

    const proj = WeaponExecutor.createChargedProjectile(worm, team, safePower, host.nextId('proj'));
    const { x: muzzleX, y: muzzleY, perfectShot: isPerfectShot } = proj;
    if (isPerfectShot) {
      host.emitEvent({ type: 'perfect_shot', x: worm.x, y: worm.y - 18, weaponId: weapon.id });
      host.emitFloatingText(worm.x, worm.y - 46, '✨ ¡DISPARO PERFECTO! +15%', '#FACC15', 1.12);
    }

    host.projectiles.push(proj);

    // Record Ghost Shot trajectory (sampled arc for next turn visual reference)
    if (host.recordLastShot) {
      const windVal = host.getWind ? host.getWind() : 0;
      const weatherDef = getWeatherById(host.getWeather ? host.getWeather() : 'clear');
      const { ax, ay } = Physics.computeBallisticAccel(
        windVal * weatherDef.windAmplifier,
        proj.affectedByWind,
        proj.gravityScale,
      );
      const pts: { x: number; y: number }[] = [{ x: muzzleX, y: muzzleY }];
      let sx = muzzleX;
      let sy = muzzleY;
      let svx = proj.vx;
      let svy = proj.vy;
      const simDt = 1 / 30;
      for (let step = 1; step <= 95; step++) {
        svx += ax * simDt;
        svy += ay * simDt;
        sx += svx * simDt;
        sy += svy * simDt;
        if (step % 2 === 0) pts.push({ x: sx, y: sy });
        if (
          sx < 0 ||
          sx > WORLD_WIDTH ||
          sy >= host.waterLevel ||
          host.terrain.isSolid(sx, sy)
        ) {
          pts.push({ x: sx, y: sy });
          break;
        }
      }
      const lastPt = pts[pts.length - 1] ?? { x: muzzleX, y: muzzleY };
      host.recordLastShot(
        worm,
        team,
        weapon.id,
        pts,
        lastPt.x,
        lastPt.y,
        worm.aimAngle,
        worm.facing,
        safePower,
      );
    }

    host.onWeaponFired?.(weapon.id, worm, team, safePower);
    host.emitEvent({
      type: 'fire_weapon',
      weaponId: weapon.id,
      x: muzzleX,
      y: muzzleY,
    });
    host.beginAction();
    host.emitHudSnapshot();
    return true;
  }

  fireInstantWeapon(
    host: WeaponHostContext,
    worm: WormEntity,
    team: TeamState,
  ): boolean {
    const weapon = getWeaponById(team.selectedWeapon);
    if (!WeaponExecutor.hasAmmo(team, weapon.id)) return false;

    const { dirX, dirY } = WeaponExecutor.getAimVector(worm);

    // 1) Látigo Cepa (Vine Whip) — does NOT end turn, strictly validates ammo!
    if (weapon.id === 'vine_whip') {
      WeaponExecutor.consumeAmmo(team, weapon.id);
      worm.rope = {
        active: true,
        shooting: true,
        anchorX: worm.x,
        anchorY: worm.y - 4,
        length: 0,
        tipX: worm.x + dirX * 14,
        tipY: worm.y - 4 + dirY * 14,
        dirX,
        dirY,
      };
      host.onToolUsed?.(weapon.id, team);
      host.emitEvent({ type: 'fire_weapon', weaponId: weapon.id, x: worm.x, y: worm.y });
      host.emitHudSnapshot();
      return true;
    }

    WeaponExecutor.consumeAmmo(team, weapon.id);
    host.setLastShotNoRetreat(Boolean(weapon.noRetreat));

    // 2) Weather strategic attacks: Danza Lluvia / Día Soleado
    if (weapon.id === 'rain_dance' || weapon.id === 'sunny_day') {
      const targetWeather: WeatherId = weapon.id === 'rain_dance' ? 'rain' : 'sun';
      host.onWeatherCast?.(targetWeather, worm, team);
      host.onWeaponFired?.(weapon.id, worm, team, 1);
      host.emitEvent({
        type: 'fire_weapon',
        weaponId: weapon.id,
        x: worm.x,
        y: worm.y,
      });
      host.beginAction();
      host.emitHudSnapshot();
      return true;
    }

    // 2b) Defensive Abilities: Protección (blocks next hit) & Pulso Cura (area ally heal)
    if (weapon.id === 'protect') {
      worm.shieldActive = true;
      host.emitEvent({ type: 'shield_activate', x: worm.x, y: worm.y, weaponId: weapon.id });
      host.emitFloatingText(worm.x, worm.y - 34, '🛡️ ¡PROTECCIÓN!', '#38BDF8', 1.15);
      host.pushLog(`${worm.name} activó Protección (bloquea el próximo impacto).`);
      host.onWeaponFired?.(weapon.id, worm, team, 1);
      host.beginAction();
      host.emitHudSnapshot();
      return true;
    }

    if (weapon.id === 'heal_pulse') {
      const healRadius = weapon.blastRadius > 0 ? weapon.blastRadius : 170;
      let healedCount = 0;
      for (const ally of host.worms) {
        if (!ally.alive || ally.hp <= 0 || ally.teamId !== team.id) continue;
        if (Math.hypot(ally.x - worm.x, ally.y - worm.y) <= healRadius) {
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, ally.hp + 25);
          ally.displayHp = Math.max(ally.displayHp ?? ally.hp, ally.hp);
          if (ally.status.burnTurns > 0 || ally.status.poisonTurns > 0) {
            ally.status.burnTurns = 0;
            ally.status.poisonTurns = 0;
          }
          const gained = Math.round(ally.hp - before);
          host.emitFloatingText(
            ally.x,
            ally.y - 34,
            gained > 0 ? `💚 +${gained} HP` : '💚 ¡Purificado!',
            '#4ADE80',
            1.1,
          );
          healedCount++;
        }
      }
      host.emitEvent({ type: 'heal_pulse', x: worm.x, y: worm.y, radius: healRadius, weaponId: weapon.id });
      host.pushLog(`${worm.name} lanzó Pulso Cura (${healedCount} aliado${healedCount === 1 ? '' : 's'}).`);
      host.onWeaponFired?.(weapon.id, worm, team, 1);
      host.beginAction();
      host.emitHudSnapshot();
      return true;
    }

    // 3) Cola Férrea (Melee — blocked by solid walls/rock)
    if (weapon.id === 'iron_tail') {
      host.onWeaponFired?.(weapon.id, worm, team, 1);
      const hits = CombatResolver.resolveMelee({
        attacker: worm,
        weaponId: weapon.id,
        dirX,
        dirY,
        worms: host.worms,
        terrain: host.terrain,
        weather: host.getWeather?.(),
        surfaceZones: host.surfaceZones,
      });
      host.emitEvent({
        type: 'melee_hit',
        x: worm.x + dirX * 26,
        y: worm.y + dirY * 26,
        weaponId: weapon.id,
      });
      for (const hit of hits) {
        host.applyHitToWorm(hit, worm, team.id, weapon.type);
      }
      host.onMeleeStrike?.(worm.x + dirX * 30, worm.y + dirY * 30, weapon.blastRadius, weapon.baseDamage);
      if (hits.length > 0) {
        host.triggerShake(10, 0.3);
      }
      host.beginAction();
      host.emitHudSnapshot();
      return true;
    }

    // 3) Voltorb Rodante
    if (weapon.id === 'rolling_voltorb') {
      const spawnX = worm.x + worm.facing * 20;
      const spawnY = worm.y - 4;
      const proj: ProjectileEntity = {
        id: host.nextId('voltorb'),
        weaponId: weapon.id,
        kind: 'voltorb',
        ownerWormId: worm.id,
        ownerTeamId: team.id,
        type: weapon.type,
        x: spawnX,
        y: spawnY,
        prevX: spawnX,
        prevY: spawnY,
        vx: worm.facing * 165,
        vy: -70,
        radius: 11,
        age: 0,
        fuse: weapon.defaultFuse ?? 6.0,
        restitution: 0.4,
        affectedByWind: 0,
        gravityScale: 1,
        baseDamage: weapon.baseDamage,
        blastRadius: weapon.blastRadius,
        knockback: weapon.knockback,
        destroysTerrain: true,
        stuck: false,
        pierceRemaining: 0,
        inTerrain: false,
        voltorbFacing: worm.facing,
        voltorbHopTimer: 0,
        rotation: 0,
        trailTimer: 0,
        alive: true,
      };
      host.projectiles.push(proj);
      host.onWeaponFired?.(weapon.id, worm, team, 1);
      host.emitEvent({ type: 'fire_weapon', weaponId: weapon.id, x: spawnX, y: spawnY });
      host.beginAction();
      host.emitHudSnapshot();
      return true;
    }

    // 4) Excavar
    if (weapon.id === 'dig') {
      this.digTickTimer = 0;
      this.digVisualTimer = 0;
      this.digSegStartX = worm.x;
      this.digSegStartY = worm.y;
      this.digHasPendingVisual = false;
      this.digSegPath = [];
      worm.dig = {
        active: true,
        remaining: weapon.digDuration ?? 2.2,
        dirX,
        dirY,
        hitWormIds: new Set<string>(),
      };
      host.onWeaponFired?.(weapon.id, worm, team, 1);
      host.emitEvent({ type: 'fire_weapon', weaponId: weapon.id, x: worm.x, y: worm.y });
      host.beginAction();
      host.emitHudSnapshot();
      return true;
    }

    // 5) Hiperrayo
    if (weapon.id === 'hyper_beam') {
      const beamLen = weapon.beamLength ?? 450;
      const beamWidth = weapon.beamWidth ?? 34;
      const originX = worm.x + dirX * 22;
      const originY = worm.y - 4 + dirY * 22;
      host.setHyperBeam({
        active: true,
        phase: 'charging',
        timer: weapon.beamChargeTime ?? 0.8,
        originX,
        originY,
        dirX,
        dirY,
        endX: originX + dirX * beamLen,
        endY: originY + dirY * beamLen,
        width: beamWidth,
        wormId: worm.id,
        teamId: team.id,
      });
      host.onWeaponFired?.(weapon.id, worm, team, 1);
      host.emitEvent({
        type: 'hyper_beam_charge',
        x: worm.x,
        y: worm.y,
        weaponId: weapon.id,
      });
      host.beginAction();
      host.emitHudSnapshot();
      return true;
    }

    return false;
  }

  executeThunder(
    host: WeaponHostContext,
    worm: WormEntity,
    team: TeamState,
    targetX: number,
    targetY: number,
  ): boolean {
    if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) return false;
    const weapon = getWeaponById('thunder');
    if (!WeaponExecutor.hasAmmo(team, weapon.id)) return false;

    WeaponExecutor.consumeAmmo(team, weapon.id);
    host.setLastShotNoRetreat(false);

    const effRadius = CombatResolver.getEffectiveBlastRadius(
      worm,
      weapon.id,
      weapon.blastRadius,
    );
    const count = weapon.strikeCount ?? 4;
    const dir = team.airstrikeDirection;

    for (let i = 0; i < count; i++) {
      const offsetX = (i - (count - 1) / 2) * 56 * dir;
      const strikeTargetX = Math.max(24, Math.min(WORLD_WIDTH - 24, targetX + offsetX));
      // Scan downward from y=12 so in Cavern maps bolts emerge from open air instead of rock
      let startY = 12;
      let startX = Math.max(20, Math.min(WORLD_WIDTH - 20, strikeTargetX - dir * 160));
      if (host.terrain.isSolid(startX, startY)) {
        const openY = host.terrain.findOpenDropY(strikeTargetX, Math.max(260, targetY));
        if (openY !== null) {
          startY = openY;
          startX = strikeTargetX - dir * 32;
        } else {
          // Fallback: find first open air pixel downward at strikeTargetX
          let foundAir = false;
          for (let scanY = 24; scanY < Math.min(host.waterLevel - 20, targetY); scanY += 4) {
            if (!host.terrain.isSolid(strikeTargetX, scanY)) {
              startX = strikeTargetX;
              startY = scanY;
              foundAir = true;
              break;
            }
          }
          if (!foundAir) continue;
        }
      }

      host.pendingLightnings.push({
        delay: i * 0.22,
        x: Math.max(20, Math.min(WORLD_WIDTH - 20, startX)),
        y: startY,
        vx: dir * (startY > 20 ? 75 : 210),
        vy: 680,
        ownerWormId: worm.id,
        ownerTeamId: team.id,
        blastRadius: effRadius,
      });
    }

    host.onWeaponFired?.(weapon.id, worm, team, 1);
    host.emitEvent({ type: 'fire_weapon', weaponId: weapon.id, x: targetX, y: Math.max(40, targetY - 120) });
    host.followCamera(targetX, Math.max(220, targetY - 80), true);
    host.beginAction();
    host.emitHudSnapshot();
    return true;
  }

  executeTeleport(
    host: WeaponHostContext,
    worm: WormEntity,
    team: TeamState,
    wx: number,
    wy: number,
  ): boolean {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return false;
    if (!WeaponExecutor.hasAmmo(team, 'teleport')) return false;

    if (wy > host.waterLevel - 22) {
      host.emitFloatingText(wx, wy - 20, '¡No puedes caer al líquido!', '#F87171', 0.95);
      return false;
    }
    if (!host.terrain.isAreaClear(wx, wy, WORM_HALF_W - 1, WORM_HALF_H - 1)) {
      host.emitFloatingText(wx, wy - 20, '¡Espacio bloqueado!', '#F87171', 0.95);
      return false;
    }
    const overlapsWorm = host.worms.some(
      (other) =>
        other.alive &&
        other.hp > 0 &&
        other.id !== worm.id &&
        Math.hypot(other.x - wx, other.y - wy) < WORM_HALF_W * 2 + 4,
    );
    if (overlapsWorm) {
      host.emitFloatingText(wx, wy - 20, '¡Ocupado por otro gusano!', '#F87171', 0.95);
      return false;
    }

    WeaponExecutor.consumeAmmo(team, 'teleport');
    host.setLastShotNoRetreat(true);
    const oldX = worm.x;
    const oldY = worm.y;

    worm.x = wx;
    worm.y = wy;
    worm.vx = 0;
    worm.vy = 0;
    worm.grounded = false;

    host.emitEvent({
      type: 'teleport',
      x: oldX,
      y: oldY,
      endX: wx,
      endY: wy,
    });
    host.followCamera(wx, wy, true);
    host.onWeaponFired?.('teleport', worm, team, 1);
    host.pushLog(`${worm.name} usó Teletransporte.`);
    host.beginAction();
    host.emitHudSnapshot();
    return true;
  }

  executeRockGirder(
    host: WeaponHostContext,
    worm: WormEntity,
    team: TeamState,
    wx: number,
    wy: number,
    angleRad: number = 0,
  ): boolean {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return false;
    if (!WeaponExecutor.hasAmmo(team, 'rock_girder')) return false;

    if (wy > host.waterLevel - 16 || wy < 40) {
      host.emitFloatingText(wx, wy - 20, '¡Zona inválida para viga!', '#F87171', 0.95);
      return false;
    }
    // Full rotated OBB check against the 92x16 girder expanded by worm half-extents + safety margin
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const halfLen = 46 + WORM_HALF_W + 4;
    const halfThick = 8 + WORM_HALF_H + 4;
    const overlapsWorm = host.worms.some((other) => {
      if (!other.alive || other.hp <= 0) return false;
      const dx = other.x - wx;
      const dy = other.y - wy;
      const localX = Math.abs(dx * cos + dy * sin);
      const localY = Math.abs(-dx * sin + dy * cos);
      return localX <= halfLen && localY <= halfThick;
    });
    if (overlapsWorm) {
      host.emitFloatingText(wx, wy - 20, '¡Demasiado cerca de un gusano!', '#F87171', 0.95);
      return false;
    }

    WeaponExecutor.consumeAmmo(team, 'rock_girder');
    host.setLastShotNoRetreat(false);
    host.onTerrainGirderStamped?.(wx, wy, angleRad);
    // Safety net: ONLY check worms near the stamped girder bbox (never distant/digging worms)
    const girderBound = Math.ceil(Math.hypot(46, 8)) + WORM_HALF_W + 8;
    for (const other of host.worms) {
      if (!other.alive || other.hp <= 0 || other.dig.active) continue;
      if (Math.abs(other.x - wx) > girderBound || Math.abs(other.y - wy) > girderBound) continue;
      let lift = 0;
      while (
        lift < 44 &&
        host.terrain.hasBodyCollision(other.x, other.y, WORM_HALF_W - 2, WORM_HALF_H - 2)
      ) {
        other.y -= 2;
        other.prevY = other.y;
        lift += 2;
      }
    }
    host.onWeaponFired?.('rock_girder', worm, team, 1);
    host.emitEvent({ type: 'girder_place', x: wx, y: wy, weaponId: 'rock_girder' });
    host.emitFloatingText(wx, wy - 22, 'VIGA ROCA', '#94A3B8', 1.0);
    host.followCamera(wx, wy, true);
    host.pushLog(`${worm.name} construyó una Viga Roca defensiva.`);
    host.beginAction();
    host.emitHudSnapshot();
    return true;
  }

  updateDigging(host: WeaponHostContext, worm: WormEntity | undefined, dt: number): void {
    if (!worm || !worm.alive || !worm.dig.active) {
      // The dig stopped outside this method (fire pressed again, turn over, drowned...): its last
      // carves were never reported. Report exactly those (no new carve here, the simulation stays
      // the same) so online clients don't keep a ghost wall at the end of the tunnel.
      if (this.digHasPendingVisual) {
        const p = this.digSegPath;
        const n = p.length;
        if (n >= 4) {
          host.onTerrainBeamCarved(p[n - 4], p[n - 3], p[n - 2], p[n - 1], this.digRadius, false, p);
        }
        this.digSegPath = [];
        this.digHasPendingVisual = false;
      }
      return;
    }

    worm.dig.remaining -= dt;
    const weapon = getWeaponById('dig');
    const digSpeed = 64;
    const nextX = worm.x + worm.dig.dirX * digSpeed * dt;
    const nextY = worm.y + worm.dig.dirY * digSpeed * dt;

    // Stop cleanly if ANY part of the worm's perimeter probes into indestructible rock
    const leadX = nextX + worm.dig.dirX * (WORM_HALF_W + 2);
    const leadY = nextY + worm.dig.dirY * (WORM_HALF_H - 2);
    const rockBlocked =
      host.terrain.get(nextX, nextY) === TERRAIN_ROCK ||
      host.terrain.get(leadX, leadY) === TERRAIN_ROCK ||
      host.terrain.get(nextX - WORM_HALF_W + 1, nextY - WORM_HALF_H + 2) === TERRAIN_ROCK ||
      host.terrain.get(nextX + WORM_HALF_W - 1, nextY - WORM_HALF_H + 2) === TERRAIN_ROCK ||
      host.terrain.get(nextX - WORM_HALF_W + 1, nextY + WORM_HALF_H - 2) === TERRAIN_ROCK ||
      host.terrain.get(nextX + WORM_HALF_W - 1, nextY + WORM_HALF_H - 2) === TERRAIN_ROCK ||
      host.terrain.get(nextX, nextY - WORM_HALF_H + 2) === TERRAIN_ROCK ||
      host.terrain.get(nextX, nextY + WORM_HALF_H - 2) === TERRAIN_ROCK;

    const digRadius = Math.max(18, Math.round(weapon.blastRadius));
    this.digRadius = digRadius;

    if (rockBlocked) {
      if (this.digHasPendingVisual) {
        const sx = Math.round(this.digSegStartX);
        const sy = Math.round(this.digSegStartY);
        const ex = Math.round(worm.x);
        const ey = Math.round(worm.y);
        host.terrain.carveBeam(sx, sy, ex, ey, digRadius);
        host.onTerrainBeamCarved(sx, sy, ex, ey, digRadius, false, this.digSegPath);
        this.digSegPath = [];
        host.onTerrainSupportCheck?.(ex, ey, digRadius + 16);
        this.digHasPendingVisual = false;
      }
      worm.dig.active = false;
      host.emitFloatingText(worm.x, worm.y - 28, '¡Roca indestructible!', '#94A3B8', 0.95);
      return;
    }

    if (!this.digHasPendingVisual) {
      this.digSegStartX = Math.round(worm.x);
      this.digSegStartY = Math.round(worm.y);
      this.digHasPendingVisual = true;
    }
    const prevX = Math.round(worm.x);
    const prevY = Math.round(worm.y);
    const rx = Math.round(nextX);
    const ry = Math.round(nextY);
    // Use carveBeam on BOTH server and client with exact integer coords + >=18px radius (never embeds worms!)
    const segRes = host.terrain.carveBeam(prevX, prevY, rx, ry, digRadius);
    this.digSegPath.push(prevX, prevY, rx, ry);
    this.digVisualTimer += dt;
    if (segRes.pixelsRemoved > 0) {
      host.recordTerrainDestroyed(worm.teamId, segRes.pixelsRemoved);
      if (this.digVisualTimer >= 0.14 || worm.dig.remaining <= dt) {
        this.digVisualTimer = 0;
        const sx = Math.round(this.digSegStartX);
        const sy = Math.round(this.digSegStartY);
        host.terrain.carveBeam(sx, sy, rx, ry, digRadius);
        host.onTerrainBeamCarved(sx, sy, rx, ry, digRadius, false, this.digSegPath);
        this.digSegPath = [];
        host.onTerrainSupportCheck?.(rx, ry, digRadius + 16);
        this.digSegStartX = rx;
        this.digSegStartY = ry;
        this.digHasPendingVisual = false;
      }
    }

    if (
      nextX > WORM_HALF_W &&
      nextX < WORLD_WIDTH - WORM_HALF_W &&
      nextY > 30 &&
      nextY < host.waterLevel + 4
    ) {
      worm.x = nextX;
      worm.y = nextY;
      worm.vx = 0;
      worm.vy = 0;
      worm.grounded = false;
    }

    for (const target of host.worms) {
      if (!target.alive || target.hp <= 0 || target.id === worm.id) continue;
      if (worm.dig.hitWormIds.has(target.id)) continue;
      if (Math.hypot(target.x - worm.x, target.y - worm.y) < 30) {
        worm.dig.hitWormIds.add(target.id);
        const hits = CombatResolver.resolveExplosion({
          cx: worm.x,
          cy: worm.y,
          blastRadius: 34,
          baseDamage: weapon.baseDamage,
          weaponKnockback: weapon.knockback,
          attackType: weapon.type,
          weaponId: weapon.id,
          attacker: worm,
          worms: [target],
          rng: host.rng,
          isExplosion: false,
          weather: host.getWeather?.(),
          surfaceZones: host.surfaceZones,
        });
        for (const h of hits) {
          host.applyHitToWorm(h, worm, worm.teamId, weapon.type);
        }
      }
    }

    // Throttle dig SFX & particle events cleanly (~7 Hz instead of 30 Hz)
    this.digTickTimer += dt;
    if (this.digTickTimer >= 0.14) {
      this.digTickTimer = 0;
      host.emitEvent({ type: 'dig_tick', x: worm.x, y: worm.y });
    }

    if (worm.dig.remaining <= 0 || worm.y >= host.waterLevel) {
      if (this.digHasPendingVisual) {
        const sx = Math.round(this.digSegStartX);
        const sy = Math.round(this.digSegStartY);
        const ex = Math.round(worm.x);
        const ey = Math.round(worm.y);
        host.terrain.carveBeam(sx, sy, ex, ey, digRadius);
        host.onTerrainBeamCarved(sx, sy, ex, ey, digRadius, false, this.digSegPath);
        this.digSegPath = [];
        host.onTerrainSupportCheck?.(ex, ey, digRadius + 16);
        this.digHasPendingVisual = false;
      }
      worm.dig.active = false;
    }
  }

  updateHyperBeam(host: WeaponHostContext, dt: number): void {
    const beam = host.getHyperBeam();
    if (!beam || !beam.active) return;

    beam.timer -= dt;

    if (beam.phase === 'charging' && beam.timer <= 0) {
      beam.phase = 'firing';
      beam.timer = 0.55;

      const weapon = getWeaponById('hyper_beam');
      const attacker = host.worms.find((w) => w.id === beam.wormId);
      const beamLen = weapon.beamLength ?? 450;
      const halfWidth = (weapon.beamWidth ?? 34) * 0.5;

      const actualLen = beamReach(host.terrain, beam.originX, beam.originY, beam.dirX, beam.dirY, beamLen);

      const ox = Math.round(beam.originX);
      const oy = Math.round(beam.originY);
      const ex = Math.round(beam.originX + beam.dirX * actualLen);
      const ey = Math.round(beam.originY + beam.dirY * actualLen);
      const beamR = Math.max(18, Math.round(halfWidth));
      beam.endX = ex;
      beam.endY = ey;

      // Exact integer beam carve so server & clients carve identical pixels + trigger collapse along shaft!
      const beamRes = host.terrain.carveBeam(ox, oy, ex, ey, beamR, false);
      host.onTerrainBeamCarved(ox, oy, ex, ey, beamR, false);
      host.recordTerrainDestroyed(beam.teamId, beamRes.pixelsRemoved);
      if (beamRes.pixelsRemoved >= 24) {
        const beamHalfLen = Math.hypot(ex - ox, ey - oy) * 0.5;
        host.onTerrainSupportCheck?.((ox + ex) * 0.5, (oy + ey) * 0.5, beamHalfLen + beamR + 24);
      }

      // Track worms already hit by beam shaft so they don't get double-hit by end explosion;
      // do NOT pre-exclude attacker so point-blank Hyper Beam self-damage works fairly!
      const hitByBeam = new Set<string>();
      for (const w of host.worms) {
        if (!w.alive || w.hp <= 0 || w.id === beam.wormId) continue;
        const vx = beam.endX - beam.originX;
        const vy = beam.endY - beam.originY;
        const lenSq = vx * vx + vy * vy || 1;
        const proj = Math.max(
          0,
          Math.min(1, ((w.x - beam.originX) * vx + (w.y - beam.originY) * vy) / lenSq),
        );
        const closestX = beam.originX + vx * proj;
        const closestY = beam.originY + vy * proj;
        if (Math.hypot(w.x - closestX, w.y - closestY) <= halfWidth + 14) {
          hitByBeam.add(w.id);
          const hits = CombatResolver.resolveExplosion({
            cx: closestX,
            cy: closestY,
            blastRadius: halfWidth + 24,
            baseDamage: Math.round(weapon.baseDamage * 0.72),
            weaponKnockback: 1.25,
            attackType: weapon.type,
            weaponId: weapon.id,
            attacker,
            worms: [w],
            rng: host.rng,
            weather: host.getWeather?.(),
            surfaceZones: host.surfaceZones,
          });
          for (const h of hits) {
            host.applyHitToWorm(h, attacker, beam.teamId, weapon.type);
          }
        }
      }

      const finalRadius = CombatResolver.getEffectiveBlastRadius(
        attacker,
        weapon.id,
        weapon.blastRadius,
      );
      host.triggerExplosion({
        cx: beam.endX,
        cy: beam.endY,
        blastRadius: finalRadius,
        baseDamage: weapon.baseDamage,
        weaponKnockback: weapon.knockback,
        attackType: weapon.type,
        weaponId: weapon.id,
        attacker,
        attackerTeamId: beam.teamId,
        destroysTerrain: true,
        excludeWormIds: hitByBeam,
      });

      host.emitEvent({
        type: 'hyper_beam_fire',
        x: beam.originX,
        y: beam.originY,
        endX: beam.endX,
        endY: beam.endY,
        radius: beam.width,
      });
      host.triggerShake(16, 0.55);
    } else if (beam.phase === 'firing' && beam.timer <= 0) {
      host.setHyperBeam(null);
    }
  }

  updatePendingLightnings(host: WeaponHostContext, dt: number): void {
    if (host.pendingLightnings.length === 0) return;
    const weapon = getWeaponById('thunder');
    for (let i = host.pendingLightnings.length - 1; i >= 0; i--) {
      const strike = host.pendingLightnings[i];
      strike.delay -= dt;
      if (strike.delay <= 0) {
        host.pendingLightnings.splice(i, 1);
        const proj: ProjectileEntity = {
          id: host.nextId('bolt'),
          weaponId: 'thunder',
          kind: 'lightning_bolt',
          ownerWormId: strike.ownerWormId,
          ownerTeamId: strike.ownerTeamId,
          type: weapon.type,
          x: strike.x,
          y: strike.y,
          prevX: strike.x,
          prevY: strike.y,
          vx: strike.vx,
          vy: strike.vy,
          radius: 8,
          age: 0,
          fuse: 0,
          restitution: 0,
          affectedByWind: 0,
          gravityScale: 0.2,
          baseDamage: weapon.baseDamage,
          blastRadius: strike.blastRadius,
          knockback: weapon.knockback,
          destroysTerrain: true,
          stuck: false,
          pierceRemaining: 0,
          inTerrain: false,
          statusEffect: weapon.statusEffect,
          rotation: Math.atan2(strike.vy, strike.vx),
          trailTimer: 0,
          alive: true,
        };
        host.projectiles.push(proj);
        host.emitEvent({ type: 'lightning_strike', x: strike.x, y: strike.y });
      }
    }
  }
}
