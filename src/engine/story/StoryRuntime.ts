import { getSkinById } from '../../data/pokemonSkins';
import { STORY_PLAYER_TEAM_ID } from '../../data/story/storyCampaign';
import type {
  StoryHud,
  StoryLevelDef,
  StoryLevelResult,
  StoryMatchConfig,
  StoryObjectiveHud,
  StoryPropKind,
  StoryStarDef,
  StoryTwistAction,
  StoryTwistDef,
  StoryTwistTrigger,
} from '../../data/story/storyTypes';
import type { BlastHitResult } from '../CombatResolver';
import type { GameEngine } from '../GameEngine';
import type { TerrainMask } from '../TerrainMask';
import { CrateEntity, INITIAL_WATER_LEVEL, TeamState, WORLD_WIDTH, WORM_HALF_H, WormEntity } from '../types';
import * as wormSys from '../game/wormSystem';

export interface StoryProp {
  id: string;
  kind: StoryPropKind;
  x: number;
  y: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  alive: boolean;
  hidden: boolean;
  /** Seconds of white flash after taking a hit (presentation only). */
  hitFlash: number;
  /** Worm held by a cage. */
  captiveWormId?: string;
}

const PROP_DEFAULTS: Record<StoryPropKind, { hp: number; radius: number }> = {
  cage: { hp: 24, radius: 26 },
  effigy: { hp: 1, radius: 18 },
  sprout: { hp: 30, radius: 17 },
};

/** Water rises smoothly toward its target (px per second) so floods read as an event, not a cut. */
const WATER_RISE_SPEED = 46;
/** No story fight can stall: from this round Gloomworm gets bored and floods the room. */
export const STORY_BOREDOM_ROUND = 14;
const BOSS_VISUAL_SCALE = 1.38;
const GLOOM_COLOR = '#A3E635';

/** Ground under x, ignoring overhangs and floating slabs: walks up from the sea bed. */
export function groundSurfaceY(terrain: TerrainMask, x: number): number {
  const ix = Math.max(1, Math.min(WORLD_WIDTH - 2, Math.round(x)));
  let y = Math.min(terrain.height - 2, Math.floor(INITIAL_WATER_LEVEL + 60));
  if (!terrain.isSolid(ix, y)) return terrain.findSurfaceY(ix) ?? INITIAL_WATER_LEVEL;
  while (y > 1 && terrain.isSolid(ix, y - 1)) y--;
  return y;
}

/**
 * Story mode rules inside the deterministic simulation. Created by initMatch only when
 * MatchConfig.story is set: it decides when a level ends, owns the props (cages, effigies,
 * sprouts), runs Gloomworm's scripted twists and boss phases, and derives stars from what really
 * happened. It never reads the clock or Math.random, so retries and tests replay exactly.
 */
export class StoryRuntime {
  readonly props: StoryProp[] = [];
  /** Bumped whenever something the HUD shows changes (part of the HUD fingerprint). */
  hudVersion = 1;

  private readonly caged = new Map<string, string>();
  private readonly captiveIds: string[] = [];
  private readonly freedRound = new Map<string, number>();
  private readonly firedTwists = new Set<number>();
  private queuedActions: StoryTwistAction[] = [];
  private lastRoundSeen = 0;
  private windMode: 'random' | 'fixed' | 'wild' = 'random';
  private windValue = 0;
  private waterRise: { perRound: number; maxLevel: number } | null = null;
  private targetWater: number;
  private shots = 0;
  private breaksThisShot = 0;
  private multiBreak = false;
  private effigiesBroken = 0;
  private cagesBroken = 0;
  private crateGrabbed = false;
  private goldCrateId: string | null = null;
  private minPlayerHp = Infinity;
  private readonly drownedEnemies = new Set<string>();
  private bossWormId: string | null = null;
  private bossPhase = 1;
  private bossHealed = 0;
  private outcome: 'victory' | 'defeat' | null = null;
  private defeatReason: string | undefined;
  private aiWormsCache: WormEntity[] | null = null;
  private readonly rosterWormIds = new Set<string>();

  constructor(
    private readonly engine: GameEngine,
    readonly level: StoryLevelDef,
    readonly cfg: StoryMatchConfig,
  ) {
    this.targetWater = engine.waterLevel;
  }

  // ==================== SETUP ====================

  /** World x of every worm in config order (player roster, captives, then enemies). */
  static spawnXs(level: StoryLevelDef, cfg: StoryMatchConfig, teamSizes: readonly number[]): number[] {
    const xs: number[] = [];
    const playerSize = teamSizes[0] ?? 0;
    for (let i = 0; i < playerSize; i++) {
      if (i < cfg.rosterCount) {
        const listed = level.playerSpawns[i];
        const lastListed = level.playerSpawns[level.playerSpawns.length - 1] ?? 500;
        xs.push(listed ?? lastListed + (i - level.playerSpawns.length + 1) * 60);
      } else {
        xs.push(level.captives?.[i - cfg.rosterCount]?.x ?? 500);
      }
    }
    for (const m of level.enemies?.members ?? []) xs.push(m.x);
    return xs;
  }

  setup(): void {
    const engine = this.engine;
    const playerTeam = this.playerTeam();
    const enemyHpMul =
      (this.cfg.bets.includes('thick_shell') ? 1.3 : 1) * (this.cfg.relaxed ? 0.75 : 1);

    if (playerTeam) {
      playerTeam.wormIds.forEach((id, idx) => {
        const worm = engine.wormById.get(id);
        if (!worm) return;
        if (idx < this.cfg.rosterCount) {
          this.rosterWormIds.add(id);
          const frac = this.cfg.rosterHpFrac[idx] ?? 1;
          worm.hp = Math.max(1, Math.round(worm.maxHp * frac));
          worm.displayHp = worm.hp;
        } else {
          const captive = this.level.captives?.[idx - this.cfg.rosterCount];
          if (captive) {
            this.caged.set(id, captive.cageId);
            this.captiveIds.push(id);
          }
        }
      });
      if (this.level.playerAmmo) {
        for (const k of Object.keys(playerTeam.ammo) as (keyof TeamState['ammo'])[]) playerTeam.ammo[k] = 0;
        for (const [k, v] of Object.entries(this.level.playerAmmo)) {
          if (v !== undefined) playerTeam.ammo[k as keyof TeamState['ammo']] = v;
        }
        const first = Object.keys(this.level.playerAmmo)[0] as keyof TeamState['ammo'] | undefined;
        if (first) playerTeam.selectedWeapon = first;
      }
    }

    const enemyTeam = engine.teams.find((t) => t.id !== STORY_PLAYER_TEAM_ID);
    const enemyAmmo = this.level.enemies?.ammo;
    if (enemyTeam && enemyAmmo) {
      for (const k of Object.keys(enemyTeam.ammo) as (keyof TeamState['ammo'])[]) enemyTeam.ammo[k] = 0;
      for (const [k, v] of Object.entries(enemyAmmo)) {
        if (v !== undefined) enemyTeam.ammo[k as keyof TeamState['ammo']] = v;
      }
      const first = Object.keys(enemyAmmo)[0] as keyof TeamState['ammo'] | undefined;
      if (first) enemyTeam.selectedWeapon = first;
    }
    enemyTeam?.wormIds.forEach((id, idx) => {
      const worm = engine.wormById.get(id);
      const def = this.level.enemies?.members[idx];
      if (!worm || !def) return;
      const maxHp = Math.max(10, Math.round(worm.maxHp * (def.hpMul ?? 1) * enemyHpMul));
      worm.maxHp = maxHp;
      worm.hp = maxHp;
      worm.displayHp = maxHp;
      if (def.boss) this.bossWormId = id;
    });

    for (const def of this.level.props ?? []) {
      const base = PROP_DEFAULTS[def.kind];
      const prop: StoryProp = {
        id: def.id,
        kind: def.kind,
        x: def.x,
        y: groundSurfaceY(engine.terrain, def.x),
        vy: 0,
        hp: def.hp ?? base.hp,
        maxHp: def.hp ?? base.hp,
        radius: base.radius,
        alive: true,
        hidden: Boolean(def.hidden),
        hitFlash: 0,
      };
      this.props.push(prop);
    }
    for (const [wormId, cageId] of this.caged) {
      const cage = this.props.find((p) => p.id === cageId);
      if (cage) cage.captiveWormId = wormId;
    }
    this.pinCaptives();

    if (this.level.goldCrate) {
      const x = this.level.goldCrate.x;
      const crate: CrateEntity = {
        id: engine.nextId('crate'),
        kind: 'rare_weapon',
        x,
        y: groundSurfaceY(engine.terrain, x) - 30,
        vy: 0,
        grounded: false,
        parachute: false,
        rewardWeaponId: this.level.goldCrate.weaponId,
        alive: true,
        bobPhase: 0,
        risky: true,
        spawnedRound: 0,
      };
      engine.crates.push(crate);
      this.goldCrateId = crate.id;
    }

    if (this.level.initialWind !== undefined) {
      this.windMode = 'fixed';
      this.windValue = this.level.initialWind;
    } else if (this.cfg.bets.includes('wild_wind')) {
      this.windMode = 'wild';
    }
  }

  // ==================== QUERIES ====================

  isCaged(wormId: string): boolean {
    return this.caged.has(wormId);
  }

  isBoss(wormId: string): boolean {
    return wormId === this.bossWormId;
  }

  visualScale(wormId: string): number {
    return wormId === this.bossWormId ? BOSS_VISUAL_SCALE : 1;
  }

  bossShieldActive(): boolean {
    return this.bossWormId !== null && this.bossPhase === 1 && Boolean(this.level.boss);
  }

  /** The AI never aims at a caged prisoner (it would just free it). */
  aiVisibleWorms(worms: WormEntity[]): WormEntity[] {
    if (this.caged.size === 0) return worms;
    if (!this.aiWormsCache || this.aiWormsCache.length + this.caged.size !== worms.length) {
      this.aiWormsCache = worms.filter((w) => !this.caged.has(w.id));
    }
    return this.aiWormsCache;
  }

  private playerTeam(): TeamState | undefined {
    return this.engine.teams.find((t) => t.id === STORY_PLAYER_TEAM_ID);
  }

  private isPlayerWorm(w: WormEntity): boolean {
    return w.teamId === STORY_PLAYER_TEAM_ID;
  }

  /** Story rounds follow the player: round N starts with the player's Nth turn. */
  get round(): number {
    return Math.max(1, this.playerTeam()?.turnsTaken ?? 1);
  }

  // ==================== HOOKS FROM THE ENGINE ====================

  /** End of TURN_INTRO: new rounds, queued twists and the wind rule. */
  onTurnIntro(): void {
    const engine = this.engine;
    const team = engine.getActiveTeam();
    if (team?.id === STORY_PLAYER_TEAM_ID) {
      const round = this.round;
      while (this.lastRoundSeen < round) {
        this.lastRoundSeen += 1;
        this.startRound(this.lastRoundSeen);
      }
    }
    if (this.queuedActions.length > 0) {
      const actions = this.queuedActions;
      this.queuedActions = [];
      for (const a of actions) this.runAction(a);
    }
    if (this.windMode === 'fixed') {
      engine.wind = this.windValue;
    } else if (this.windMode === 'wild') {
      const sign = engine.rng.chance(0.5) ? 1 : -1;
      engine.wind = sign * engine.rng.int(70, 100);
    }
    this.hudVersion++;
  }

  private startRound(round: number): void {
    // Rising water advances first so a twist that starts it this round adds exactly one step
    if (this.waterRise && round > 1) this.raiseWater();
    this.fireTwists((t) => 'round' in t && t.round === round, true);
    if (round === STORY_BOREDOM_ROUND && this.level.enemies) {
      if (this.waterRise) {
        this.waterRise = { perRound: Math.max(this.waterRise.perRound, 30), maxLevel: 300 };
      } else {
        this.runAction({ kind: 'water_rise', perRound: 30, maxLevel: 300 });
      }
      this.runAction({ kind: 'banner', text: '¡GLOOMWORM SE ABURRE: EL AGUA SUBE!', color: '#F43F5E' });
      this.say('Me aburro. Que suba el agua y acabemos con esto.');
    }
    this.healBossFromSprouts();
  }

  /** Every fixed step, after worms moved. */
  update(dt: number): void {
    const engine = this.engine;
    if (engine.waterLevel > this.targetWater) {
      engine.waterLevel = Math.max(this.targetWater, engine.waterLevel - WATER_RISE_SPEED * dt);
    }

    for (const prop of this.props) {
      if (prop.hitFlash > 0) prop.hitFlash = Math.max(0, prop.hitFlash - dt);
      if (!prop.alive || prop.hidden) continue;
      this.settleProp(prop, dt);
    }
    this.pinCaptives();

    for (const w of engine.worms) {
      if (this.isPlayerWorm(w)) {
        if (w.alive && !this.caged.has(w.id) && w.hp < this.minPlayerHp) this.minPlayerHp = w.hp;
      } else if (!w.alive && w.drowned && !this.drownedEnemies.has(w.id)) {
        this.drownedEnemies.add(w.id);
        this.hudVersion++;
      }
    }

    this.updateBossPhase();
  }

  private settleProp(prop: StoryProp, dt: number): void {
    const terrain = this.engine.terrain;
    const supported =
      terrain.isSolid(prop.x, prop.y + 1) ||
      terrain.isSolid(prop.x - 7, prop.y + 1) ||
      terrain.isSolid(prop.x + 7, prop.y + 1);
    if (supported) {
      prop.vy = 0;
      // Ground welded back above it (girder): pop the prop on top
      let guard = 0;
      while (terrain.isSolid(prop.x, prop.y) && guard++ < 40) prop.y -= 1;
      return;
    }
    prop.vy = Math.min(900, prop.vy + 980 * dt);
    const steps = Math.max(1, Math.ceil((prop.vy * dt) / 4));
    for (let i = 0; i < steps; i++) {
      prop.y += (prop.vy * dt) / steps;
      if (terrain.isSolid(prop.x, prop.y + 1)) {
        prop.vy = 0;
        break;
      }
    }
    if (prop.y >= this.engine.waterLevel) {
      this.engine.emitEvent({ type: 'splash', x: prop.x, y: this.engine.waterLevel, intensity: 0.8 });
      this.breakProp(prop, 'sunk');
    }
  }

  /** Caged worms hang inside their cage and drown with it if the water covers them. */
  private pinCaptives(): void {
    const engine = this.engine;
    for (const [wormId, cageId] of this.caged) {
      const worm = engine.wormById.get(wormId);
      const cage = this.props.find((p) => p.id === cageId);
      if (!worm || !cage) continue;
      if (!worm.alive) {
        this.caged.delete(wormId);
        this.aiWormsCache = null;
        continue;
      }
      const y = cage.y - WORM_HALF_H - 2;
      worm.x = cage.x;
      worm.y = y;
      worm.prevX = cage.x;
      worm.prevY = y;
      worm.vx = 0;
      worm.vy = 0;
      worm.grounded = true;
      worm.tumbling = false;
      worm.skidding = false;
      if (worm.y >= engine.waterLevel + 4) {
        this.caged.delete(wormId);
        this.aiWormsCache = null;
        cage.alive = false;
        wormSys.drownWorm(engine, worm, true);
        engine.emitFloatingText(cage.x, engine.waterLevel - 40, `${worm.name} se ha ahogado`, '#F43F5E', 1.15);
        this.say(`Glu, glu. Adiós, ${worm.name}.`);
        this.hudVersion++;
      }
    }
  }

  onBlast(cx: number, cy: number, radius: number, damage: number): void {
    if (this.props.length === 0 || radius <= 0) return;
    for (const prop of this.props) {
      if (!prop.alive || prop.hidden) continue;
      const centerY = prop.y - prop.radius;
      const reach = radius + prop.radius;
      const d = Math.hypot(prop.x - cx, centerY - cy);
      if (d > reach) continue;
      const dmg = Math.max(10, Math.round(damage * (1 - 0.4 * (d / reach))));
      prop.hp -= dmg;
      prop.hitFlash = 0.25;
      if (prop.hp <= 0) this.breakProp(prop, 'hit');
      else this.engine.emitFloatingText(prop.x, centerY - 26, `-${dmg}`, '#FDE68A', 0.9);
      this.hudVersion++;
    }
  }

  onWeaponFired(teamId: string): void {
    if (teamId !== STORY_PLAYER_TEAM_ID) return;
    this.shots += 1;
    this.breaksThisShot = 0;
    this.hudVersion++;
  }

  onCratePicked(crate: CrateEntity, worm: WormEntity): void {
    if (crate.id !== this.goldCrateId) return;
    this.goldCrateId = null;
    if (this.isPlayerWorm(worm)) {
      this.crateGrabbed = true;
      this.say('¿Te llevas mi caja dorada? Qué maleducado.');
    } else {
      this.say('La caja dorada para mis chicos. Qué pena, qué pena.');
    }
    this.hudVersion++;
  }

  /**
   * The guardian is heavy (a third of the knockback) and, in phase 1, only super-effective hits
   * get through its leaf armour.
   */
  filterHit(target: WormEntity, hit: BlastHitResult): BlastHitResult {
    if (target.id !== this.bossWormId) return hit;
    const heavy = { ...hit, knockbackVx: hit.knockbackVx * 0.33, knockbackVy: hit.knockbackVy * 0.33 };
    if (!this.bossShieldActive() || hit.damage <= 0) return heavy;
    if (hit.effectivenessCategory === 'super') return heavy;
    this.engine.emitFloatingText(target.x, target.y - 48, '¡La coraza lo bloquea!', '#86EFAC', 1.15);
    this.engine.emitEvent({ type: 'shield_block', x: target.x, y: target.y, wormId: target.id });
    return { ...hit, damage: 0, knockbackVx: hit.knockbackVx * 0.15, knockbackVy: hit.knockbackVy * 0.15, appliedStatus: null };
  }

  /**
   * A guardian knocked into the sea would end the fight in phase 1. Gloomworm fishes it out
   * instead: back on its ground, minus 15% of its max HP.
   */
  rescueBossFromWater(worm: WormEntity): boolean {
    if (worm.id !== this.bossWormId || !worm.alive) return false;
    const engine = this.engine;
    const homeX = this.bossPhase >= 2
      ? (this.level.twists ?? []).flatMap((t) => t.actions).find((a) => a.kind === 'boss_relocate')?.x
      : undefined;
    const x = homeX ?? this.level.enemies?.members.find((m) => m.boss)?.x ?? worm.x;
    const penalty = Math.round(worm.maxHp * 0.15);
    // A flooded home or a lethal penalty: this time the guardian really drowns
    const homeDry = groundSurfaceY(engine.terrain, x) - WORM_HALF_H * 2 - 30 < Math.min(engine.waterLevel, this.targetWater);
    if (!homeDry || worm.hp - penalty <= 0) return false;
    engine.emitEvent({ type: 'splash', x: worm.x, y: engine.waterLevel, intensity: 1.2 });
    worm.hp -= penalty;
    this.relocateBoss(x);
    worm.status.burnTurns = 0;
    engine.emitFloatingText(worm.x, worm.y - 52, `-${penalty} ¡Rescatado por Gloomworm!`, '#A3E635', 1.15);
    this.say('¿Creías que se ahogaría? Es una planta: le encanta el agua. Pero algo le ha dolido, sí.');
    this.hudVersion++;
    return true;
  }

  // ==================== PROPS ====================

  private breakProp(prop: StoryProp, how: 'hit' | 'sunk'): void {
    if (!prop.alive) return;
    const engine = this.engine;
    prop.alive = false;
    prop.hp = 0;
    engine.emitEvent({ type: 'story_prop_break', x: prop.x, y: prop.y - prop.radius, text: prop.kind });
    engine.camera.triggerShake(4, 0.2);

    if (prop.kind === 'cage') {
      const wormId = prop.captiveWormId;
      const worm = wormId ? engine.wormById.get(wormId) : undefined;
      if (wormId && worm && worm.alive && this.caged.has(wormId)) {
        this.caged.delete(wormId);
        this.aiWormsCache = null;
        if (how === 'sunk') {
          wormSys.drownWorm(engine, worm, true);
        } else {
          this.freedRound.set(wormId, this.round);
          worm.grounded = false;
          worm.vy = -120;
          engine.emitFloatingText(worm.x, worm.y - 44, `¡${worm.name} es libre!`, '#4ADE80', 1.3);
          engine.spawnSpeechBubble(worm, '¡Por fin! ¡Vamos a por ellos!', 2.2, '#4ADE80');
          engine.pushLog(`¡${worm.name} ha salido de la jaula y se une al combate!`);
        }
      }
      this.cagesBroken += 1;
      this.fireTwists((t) => 'cagesBroken' in t && t.cagesBroken === this.cagesBroken, false);
    } else if (prop.kind === 'effigy') {
      this.effigiesBroken += 1;
      this.breaksThisShot += 1;
      if (this.breaksThisShot >= 2) this.multiBreak = true;
      engine.emitFloatingText(prop.x, prop.y - 50, '¡Efigie rota!', GLOOM_COLOR, 1.15);
      this.fireTwists((t) => 'effigiesBroken' in t && t.effigiesBroken === this.effigiesBroken, false);
    } else if (prop.kind === 'sprout') {
      engine.emitFloatingText(prop.x, prop.y - 44, '¡Brote arrancado!', '#4ADE80', 1.1);
    }
    this.hudVersion++;
  }

  // ==================== TWISTS ====================

  /**
   * Round twists run at once (we are at a turn start). Event twists (a cage, an effigy, a boss
   * phase) speak right away but their world changes wait for the next turn start, so nothing
   * moves under a projectile mid-flight.
   */
  private fireTwists(match: (t: StoryTwistTrigger) => boolean, immediate: boolean): void {
    const twists: readonly StoryTwistDef[] = this.level.twists ?? [];
    twists.forEach((twist, idx) => {
      if (this.firedTwists.has(idx) || !match(twist.trigger)) return;
      this.firedTwists.add(idx);
      for (const action of twist.actions) {
        if (immediate || action.kind === 'say' || action.kind === 'banner') this.runAction(action);
        else this.queuedActions.push(action);
      }
    });
  }

  private runAction(action: StoryTwistAction): void {
    const engine = this.engine;
    switch (action.kind) {
      case 'say':
        this.say(action.text);
        break;
      case 'banner':
        engine.bannerText = action.text;
        engine.bannerColor = action.color ?? GLOOM_COLOR;
        engine.emitEvent({ type: 'story_twist', text: action.text });
        break;
      case 'wind':
        this.windMode = 'fixed';
        this.windValue = action.value;
        engine.wind = action.value;
        break;
      case 'wild_wind':
        this.windMode = 'wild';
        break;
      case 'water_rise':
        this.waterRise = { perRound: action.perRound, maxLevel: action.maxLevel };
        this.raiseWater();
        break;
      case 'mines_near_player':
        this.dropMines(action.count);
        break;
      case 'boss_relocate':
        this.relocateBoss(action.x);
        break;
      case 'activate_props':
        for (const prop of this.props) {
          if (!action.ids.includes(prop.id) || !prop.hidden) continue;
          prop.hidden = false;
          prop.y = groundSurfaceY(engine.terrain, prop.x);
          engine.emitEvent({ type: 'story_twist', x: prop.x, y: prop.y - 20, text: 'sprout' });
        }
        break;
    }
    this.hudVersion++;
  }

  private say(text: string): void {
    this.engine.emitEvent({ type: 'story_line', text });
    this.engine.pushLog(`Gloomworm: «${text}»`);
  }

  private raiseWater(): void {
    if (!this.waterRise) return;
    this.targetWater = Math.max(this.waterRise.maxLevel, this.targetWater - this.waterRise.perRound);
  }

  private dropMines(count: number): void {
    const engine = this.engine;
    const targets = engine.worms.filter((w) => w.alive && w.hp > 0 && this.isPlayerWorm(w) && !this.caged.has(w.id));
    if (targets.length === 0) return;
    for (let i = 0; i < count; i++) {
      const t = targets[i % targets.length];
      const side = engine.rng.chance(0.5) ? 1 : -1;
      const x = Math.max(80, Math.min(WORLD_WIDTH - 80, t.x + side * engine.rng.range(55, 95)));
      const dropY = engine.terrain.findOpenDropY(x, engine.waterLevel - 40) ?? 60;
      engine.crates.push({
        id: engine.nextId('crate'),
        kind: 'mine',
        x,
        y: dropY,
        vy: 150,
        grounded: false,
        parachute: true,
        mineArmed: false,
        mineTriggered: false,
        mineFuse: 1.2,
        spawnedRound: engine.turnMachine.roundCount,
        alive: true,
        bobPhase: i,
      });
    }
    engine.emitEvent({ type: 'crate_drop', x: targets[0].x, y: 80 });
  }

  private relocateBoss(x: number): void {
    const engine = this.engine;
    const boss = this.bossWormId ? engine.wormById.get(this.bossWormId) : undefined;
    if (!boss || !boss.alive) return;
    const fromX = boss.x;
    const fromY = boss.y;
    const y = groundSurfaceY(engine.terrain, x) - WORM_HALF_H - 1;
    boss.x = x;
    boss.y = y;
    boss.prevX = x;
    boss.prevY = y;
    boss.vx = 0;
    boss.vy = 0;
    boss.grounded = true;
    boss.rope.active = false;
    engine.emitEvent({ type: 'teleport', x: fromX, y: fromY, endX: x, endY: y, wormId: boss.id });
    engine.camera.follow(x, y, true);
  }

  private healBossFromSprouts(): void {
    const boss = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
    if (!boss || !boss.alive || !this.level.boss) return;
    for (const prop of this.props) {
      if (prop.kind !== 'sprout' || !prop.alive || prop.hidden) continue;
      const heal = Math.min(this.level.boss.sproutHeal, boss.maxHp - boss.hp);
      if (heal <= 0) continue;
      boss.hp += heal;
      this.bossHealed += heal;
      this.engine.emitFloatingText(boss.x, boss.y - 56, `+${heal} Brote`, '#4ADE80', 1.1);
      this.engine.emitEvent({ type: 'heal_pulse', x: prop.x, y: prop.y - 16, radius: 60 });
    }
  }

  private updateBossPhase(): void {
    const boss = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
    const def = this.level.boss;
    if (!boss || !def || !boss.alive) return;
    const ratio = boss.hp / Math.max(1, boss.maxHp);
    if (this.bossPhase === 1 && ratio <= def.phase2At) {
      this.bossPhase = 2;
      this.fireTwists((t) => 'bossPhase' in t && t.bossPhase === 2, false);
    }
    if (this.bossPhase === 2 && ratio <= def.phase3At) {
      this.bossPhase = 3;
      this.fireTwists((t) => 'bossPhase' in t && t.bossPhase === 3, false);
    }
  }

  // ==================== OUTCOME ====================

  private alivePlayerWorms(): WormEntity[] {
    return this.engine.worms.filter((w) => this.isPlayerWorm(w) && w.alive && w.hp > 0 && !this.caged.has(w.id));
  }

  private enemiesAlive(): number {
    return this.engine.worms.filter((w) => !this.isPlayerWorm(w) && w.alive && w.hp > 0).length;
  }

  private captivesAlive(): number {
    return this.captiveIds.filter((id) => {
      const w = this.engine.wormById.get(id);
      return Boolean(w && w.alive && w.hp > 0);
    }).length;
  }

  private limitedAmmoLeft(): number {
    const team = this.playerTeam();
    if (!team || !this.level.playerAmmo) return Infinity;
    let total = 0;
    for (const k of Object.keys(this.level.playerAmmo) as (keyof TeamState['ammo'])[]) {
      total += team.ammo[k] ?? 0;
    }
    return total;
  }

  private objectiveDone(kind: StoryLevelDef['objectives'][number]['kind']): boolean {
    switch (kind) {
      case 'eliminate':
        return this.enemiesAlive() === 0;
      case 'free_captives':
        return this.caged.size === 0 && this.freedRound.size > 0;
      case 'destroy_effigies':
        return !this.props.some((p) => p.kind === 'effigy' && p.alive);
      case 'defeat_boss': {
        const boss = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
        return !boss || !boss.alive || boss.hp <= 0;
      }
    }
  }

  /** Called by the turn machine at the end of every turn: null while the level is still going. */
  evaluate(): 'victory' | 'defeat' | null {
    if (this.outcome) return this.outcome;
    if (this.alivePlayerWorms().length === 0) {
      this.outcome = 'defeat';
      this.defeatReason = 'Tu equipo ha caído';
    } else if (this.level.defeatIfCaptivesLost && this.captiveIds.length > 0 && this.captivesAlive() === 0) {
      this.outcome = 'defeat';
      this.defeatReason = 'Los prisioneros se han ahogado';
    } else if (this.level.objectives.every((o) => this.objectiveDone(o.kind))) {
      this.outcome = 'victory';
    } else if (this.level.playerAmmo && this.limitedAmmoLeft() <= 0 && !this.engine.projectiles.some((p) => p.alive)) {
      this.outcome = 'defeat';
      this.defeatReason = 'Te has quedado sin disparos';
    }
    if (this.outcome) this.hudVersion++;
    return this.outcome;
  }

  private starMet(star: StoryStarDef, won: boolean): boolean {
    if (!won) return false;
    switch (star.kind) {
      case 'free_all_by_round':
        return (
          this.captiveIds.length > 0 &&
          this.freedRound.size === this.captiveIds.length &&
          [...this.freedRound.values()].every((r) => r <= star.round)
        );
      case 'min_hp':
        return this.minPlayerHp >= star.hp;
      case 'grab_crate':
        return this.crateGrabbed;
      case 'win_by_round':
        return this.round <= star.round;
      case 'rescue_all':
        return this.captiveIds.length > 0 && this.captivesAlive() === this.captiveIds.length && this.caged.size === 0;
      case 'max_shots':
        return this.shots <= star.shots;
      case 'multi_break':
        return this.multiBreak;
      case 'drown_enemies':
        return this.drownedEnemies.size >= star.count;
      case 'no_losses':
        return !this.engine.worms.some((w) => this.isPlayerWorm(w) && !w.alive && !this.captiveIds.includes(w.id))
          && this.captivesAlive() === this.captiveIds.length;
      case 'boss_heal_under':
        return this.bossHealed < star.hp;
    }
  }

  buildResult(): StoryLevelResult {
    const outcome = this.evaluate() ?? 'defeat';
    const won = outcome === 'victory';
    const team = this.playerTeam();
    return {
      levelId: this.level.id,
      outcome,
      defeatReason: won ? undefined : this.defeatReason ?? 'Has abandonado',
      stars: [won, this.starMet(this.level.stars[0], won), !this.cfg.relaxed && this.starMet(this.level.stars[1], won)],
      rounds: this.round,
      shots: this.shots,
      playerWorms: (team?.wormIds ?? []).map((id, idx) => {
        const w = this.engine.wormById.get(id)!;
        const captive = idx >= this.cfg.rosterCount ? this.level.captives?.[idx - this.cfg.rosterCount] : undefined;
        return {
          skinId: w.skinId,
          name: w.name,
          hpFrac: w.alive ? Math.max(0, Math.min(1, w.hp / Math.max(1, w.maxHp))) : 0,
          alive: w.alive && w.hp > 0,
          fromRoster: this.rosterWormIds.has(id),
          joinsRoster: Boolean(captive?.joinsRoster),
          freed: this.freedRound.has(id),
        };
      }),
    };
  }

  // ==================== HUD ====================

  getHud(): StoryHud {
    const objectives: StoryObjectiveHud[] = this.level.objectives.map((o) => {
      switch (o.kind) {
        case 'eliminate': {
          const total = this.level.enemies?.members.length ?? 0;
          return { label: 'Vence a los rivales', done: this.objectiveDone('eliminate'), progress: `${total - this.enemiesAlive()}/${total}` };
        }
        case 'free_captives': {
          const total = this.captiveIds.length;
          return { label: 'Libera a los prisioneros', done: this.objectiveDone('free_captives'), progress: `${this.freedRound.size}/${total}` };
        }
        case 'destroy_effigies': {
          const total = this.props.filter((p) => p.kind === 'effigy').length;
          return { label: 'Rompe las efigies', done: this.objectiveDone('destroy_effigies'), progress: `${this.effigiesBroken}/${total}` };
        }
        case 'defeat_boss':
          return { label: `Derrota al ${this.level.boss?.name ?? 'Guardián'}`, done: this.objectiveDone('defeat_boss') };
      }
    });

    const alerts: string[] = [];
    if (this.level.playerAmmo) {
      const left = this.limitedAmmoLeft();
      alerts.push(`Disparos: ${left === Infinity ? '∞' : left}`);
    }
    if (this.waterRise && this.targetWater > this.waterRise.maxLevel) alerts.push('El agua sube cada ronda');
    if (this.windMode === 'fixed' && this.windValue !== 0) alerts.push('Viento fijado por Gloomworm');
    if (this.windMode === 'wild') alerts.push('Viento loco');
    const sprouts = this.props.filter((p) => p.kind === 'sprout' && p.alive && !p.hidden).length;
    if (sprouts > 0) alerts.push(`Brotes activos: ${sprouts} (curan al jefe)`);
    if (this.caged.size > 0 && this.waterRise) {
      const lowest = Math.max(...[...this.caged.keys()].map((id) => this.engine.wormById.get(id)?.y ?? 0));
      const margin = this.targetWater - lowest;
      if (margin < 60) alerts.push('¡Una jaula está a punto de inundarse!');
    }

    let boss: StoryHud['boss'];
    const bossWorm = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
    if (bossWorm && this.level.boss) {
      boss = {
        name: this.level.boss.name,
        hp: Math.max(0, Math.ceil(bossWorm.hp)),
        maxHp: bossWorm.maxHp,
        phase: this.bossPhase,
        shield: this.bossShieldActive(),
        shieldLabel: this.level.boss.shieldLabel,
      };
    }

    return {
      levelCode: this.level.code,
      title: this.level.title,
      objectives,
      alerts,
      boss,
      version: this.hudVersion,
    };
  }

  /** Name for a captive overhead label ("Prisionero"). */
  captiveLabel(wormId: string): string | null {
    if (!this.caged.has(wormId)) return null;
    const w = this.engine.wormById.get(wormId);
    return w ? `${getSkinById(w.skinId).name} · enjaulado` : null;
  }
}
