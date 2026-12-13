import { getBiomeById } from '../../data/biomes';
import { getSkinById } from '../../data/pokemonSkins';
import { STORY_PLAYER_TEAM_ID } from '../../data/story/storyCampaign';
import { fossilForLevel } from '../../data/story/storyFossils';
import type {
  EruptionStyle,
  StoryHud,
  StoryLevelDef,
  StoryLevelResult,
  StoryMatchConfig,
  StoryObjectiveDef,
  StoryObjectiveHud,
  StoryPropKind,
  StoryStarDef,
  StoryTwistAction,
  StoryTwistDef,
  StoryTwistTrigger,
} from '../../data/story/storyTypes';
import { getWeaponById, WEAPONS, WeaponId } from '../../data/weapons';
import type { ElementType } from '../../data/typeChart';
import type { BlastHitResult } from '../CombatResolver';
import type { GameEngine } from '../GameEngine';
import type { TerrainMask } from '../TerrainMask';
import {
  CrateEntity,
  INITIAL_WATER_LEVEL,
  ProjectileEntity,
  TeamState,
  WORLD_WIDTH,
  WORM_HALF_H,
  WormEntity,
} from '../types';
import * as combatSys from '../game/combat';
import { TERRAIN_ROCK } from '../terrain/terrainMaskShared';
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
  /** Candle lit / bell rung / lever pulled / flag touched / bomb about to blow. */
  lit: boolean;
  order?: number;
  label?: string;
  pair?: string;
  /** Bombs: rounds left before blowing up on their own. */
  timer?: number;
}

/** The level's buried fossil: found once the rock at its spot has been blasted away. */
export interface StoryFossilState {
  id: string;
  sprite: number;
  title: string;
  x: number;
  y: number;
  found: boolean;
}

/** How deep under the surface fossils are buried (px): one or two blasts to dig out. */
const FOSSIL_DEPTH = 46;

/** A spot that blows up at the end of the round (shown one round ahead), or the boss's next island. */
export interface StoryMark {
  x: number;
  y: number;
  r: number;
  style: EruptionStyle | 'hop' | 'turret';
  /** Damage of this mark (turrets); eruptions use the eruption's damage. */
  dmg?: number;
  /** Turret that aims at this mark. */
  owner?: string;
}

const ERUPTION_STYLES = new Set<StoryMark['style']>(['lava', 'rock', 'burrow']);

const PROP_DEFAULTS: Record<StoryPropKind, { hp: number; radius: number }> = {
  cage: { hp: 24, radius: 26 },
  effigy: { hp: 1, radius: 18 },
  sprout: { hp: 30, radius: 17 },
  flag: { hp: 1, radius: 20 },
  candle: { hp: 1, radius: 16 },
  bell: { hp: 1, radius: 18 },
  lever: { hp: 1, radius: 16 },
  bellows: { hp: 30, radius: 24 },
  portal: { hp: 1, radius: 24 },
  bomb: { hp: 1, radius: 16 },
  zone: { hp: 1, radius: 95 },
  turret: { hp: 40, radius: 22 },
  spring: { hp: 1, radius: 70 },
};

/** Props that never react to blasts. */
const INERT = new Set<StoryPropKind>(['flag', 'portal', 'zone', 'spring']);
const TURRET_RANGE = 1100;
const TURRET_DAMAGE = 22;
const SPRING_HEAL = 20;
const BOMB_RADIUS = 85;
const BOMB_DAMAGE = 42;

/** Props that explosions destroy (the others react instead). */
const BREAKABLE = new Set<StoryPropKind>(['cage', 'effigy', 'sprout', 'bellows', 'turret']);

/** Water rises smoothly toward its target (px per second) so floods read as an event, not a cut. */
const WATER_SPEED = 46;
const BOSS_VISUAL_SCALE = 1.38;
const GLOOM_COLOR = '#A3E635';
const DANGER = '#F43F5E';

const CAPTIVE_FREE_LINES: Record<string, string> = {
  blastworm: '¡POR FIN! ¡Sin pasar la ITV y encerrado con este tufo! ¡A repartir manguerazos!',
  venuworm: '¡Me cago en Gloomworm! ¡Me copiaba el invernadero de Ruta 5 y encima me enjaula!',
  pikaworm: '¡Pika-QUE TE JODAN, Gloomworm! ¡Mis abogados de Nintendo te embargan hasta la bandana!',
  jigglyworm: '¡Lalaaa… AHORA OS PINTO LA CARA Y OS PLANTO UNA GRANADA, CABRONES!',
  snorworm: '¡Me habéis jodido la siesta dentro de la vitrina! ¡A repartir hostias!',
  lucaworm: '¡Siento el aura del Coleccionista… apesta a especulador! ¡A por él!',
  ludicoworm: '¡Hostia tronco, menuda empalmada llevaba en esa jaula! ¡Pasa las bombas!',
  psyduworm: '¡Ayyy mi cabeza… me meto un Enantyum y reviento a estos porteros!',
};

const BOSS_PHASE_LINES: Record<string, { p2: string; p3: string }> = {
  torterworm: {
    p2: '¡ME HABÉIS CHAMUSCAO EL CÉSPED, CABRONES! ¡SACO LOS BROTES Y LA DERRAMA!',
    p3: '¡SE ACABÓ LA JUNTA DE VECINOS! ¡GLOOMWORM, SUELTA LAS MINAS YA!',
  },
  gyaraworm: {
    p2: '¡SEIS AÑOS SIENDO MAGIKARP PA QUE ME VACILÉIS! ¡TRAGAD REMOLINOS!',
    p3: '¡ME CAGO EN COSTAS Y EN VUESTRAS TOALLAS! ¡TSUNAMI PA TODOS!',
  },
  incineworm: {
    p2: '¡AQUÍ NO HAY ÁRBITRO, PRINGAOS! ¡SILLAZO EN LLAMAS Y ERUPCIONES!',
    p3: '¡EL CINTURÓN NO SE TOCA! ¡OS VOY A DEJAR EL SUELO HECHO BRASAS!',
  },
  gengworm: {
    p2: '¡JEJEJE… ME CAMBIO DE SITIO CONTIGO Y DE PASO TE CHORICEO LOS CALCETINES!',
    p3: '¡APAGÓN POR IMPAGO A LA ELÉCTRICA! ¡A VER SI ME VEIS AHORA, TOLAIS!',
  },
  tyranworm: {
    p2: '¡CONSTRUCTORA TYRANWORM AL ATAQUE! ¡OS TIRO EL TECHO SIN PERMISO!',
    p3: '¡VOY A DEJAR ESTO COMO UN DESCAMPAO DE POLÍGONO! ¡A NADAR!',
  },
  gloomworm: {
    p2: '¡RESPETAD MI AUTORIDAD, CABRONES! ¡SACO MI TUFO DE RUTA 5 Y APAGO LA LUZ!',
    p3: '¡NI EN HACIENDA ME HAN APRETADO TANTO! ¡GAS Y BOMBAS PA TODOS!',
  },
  togeworm: {
    p2: '¡PAZ, AMOR Y EMBARGO CAUTELAR EN VUESTRA CARA, MOROSOS!',
    p3: '¡RECARGO DE APREMIO DEL 200 %! ¡A PAGAR EN ESPECIE, PRINGAOS!',
  },
  greniworm: {
    p2: '¡CON LA LANCHA NO ME PILLA NI LA GUARDIA CIVIL! ¡TOMAD FARDOS EXPLOSIVOS!',
    p3: '¡MASCLETÀ MARINA Y TSUNAMI! ¡A BUCEAR CON LOS PERCEBES!',
  },
  dragoworm: {
    p2: '¡CORREOS EXPRÉS: PAQUETE CONGELADO SIN AVISO EN EL BUZÓN!',
    p3: '¡TENGO TRES ÓRDENES DE ALEJAMIENTO Y HOY OS CAE LA CUARTA EN FORMA DE ERUPCIÓN!',
  },
  mewtworm: {
    p2: '¡NO TOQUÉIS MIS VITRINAS GRADUADAS PSA 10, PLEBEYOS DE MIERDA!',
    p3: '¡SOY UN CLON CON CARTERA DE CRIPTOS Y VOY A LIQUIDAROS EL MAPA ENTERO!',
  },
  flygaworm: {
    p2: '¡ME DEJARON SIN MEGA EVOLUCIÓN, PUES YO OS DEJO SIN GRAVEDAD, CABRONES!',
    p3: '¡SE ACABÓ VOLAR! ¡GRAVEDAD DE PLOMO Y MINAS PA TODOS LOS MANCOS!',
  },
  mimiworm: {
    p2: '¡ERROR 404! ¡MI TRAPO DEL CHINO SE MULTIPLICA Y OS BARAJA EL SERVIDOR!',
    p3: '¡PANTALLAZO NEGRO Y TRAGAPERRAS! ¡A VER QUÉ ARMA TE SALE, PRINGAO!',
  },
  snorworm: {
    p2: '¡NO ESTOY GORDO, SOY DE HUESO ANCHO! ¡TORRETAS ARRIBA QUE ME JODÉIS LA SIESTA!',
    p3: '¡CIERRE PERIMETRAL! ¡GAS, MINAS Y CERO PIEDAD CON LOS PESADOS!',
  },
  cerulworm: {
    p2: '¡NO ES UNA FASE, MAMÁ! ¡APAGO LA LUZ Y OS CAMBIO DE SITIO!',
    p3: '¡OS RAJO EL MAPA COMO HACIENDA RAJA LA NÓMINA! ¡TODO AL ABISMO!',
  },
  metaworm: {
    p2: '¡NO PIERDO: REDISEÑO CON UN 400 % DE SOBRECOSTE! ¡GRAVEDAD FUERA!',
    p3: '¡DEMOLICIÓN TOTAL! ¡QUE CAIGAN LOS BORDES, SUBA EL GAS Y GIRE LA RULETA!',
  },
  alakaworm: {
    p2: '¡5.000 DE IQ Y TRES CAFÉS CARGADOS! ¡TURNOS DE 20 SEGUNDOS Y MINAS!',
    p3: '¡BOTÓN ROJO PA TODOS! ¡VEREDICTO FINAL CON VENDAVAL EN VUESTRA CARA!',
  },
  zapworm: {
    p2: '¡200.000 VOLTIOS Y CERO ANTIDOPING! ¡15 SEGUNDOS POR TURNO, LENTOS!',
    p3: '¡ÚLTIMA VUELTA CON MAREA BESTIAL Y MINAS! ¡NO ME PILLA NI EL RADAR!',
  },
  lucaworm: {
    p2: '¡ME HA SUBIDO EL BATIDO DEL GYM! ¡15 SEGUNDOS Y TE HAGO EL CAMBIAZO!',
    p3: '¡FUERA FOCOS Y MINAS AL SUELO! ¡EL HONOR ME LO DEJÉ EN EL CAMERINO!',
  },
  jigglyworm: {
    p2: '¡TRES DÍAS DE EMPALMADA Y CÁMARAS EN DIRECTO! ¡NADIE ME QUITA EL FOCO!',
    p3: '¡MÁQUINA DE HUMO DE RUTA 5 Y RULETA! ¡A CANTAR A LA LLORERÍA, PRINGAOS!',
  },
  sylveworm: {
    p2: '¡ESTO ES TELEVISIÓN DE VERDAD! ¡DOBLES, CÁMARAS Y CAMBIO DE PLANO!',
    p3: '¡FINAL DE INFARTO A 50 PV! ¡SI CAE MI AUDIENCIA NOS HUNDIMOS TODOS!',
  },
};
const PARK_X = -600;
const PARK_Y = -600;
/** No story fight can stall: from this round Gloomworm gets bored and floods the room. */
export const STORY_BOREDOM_ROUND = 14;

/** Ground under x, ignoring overhangs and floating slabs: walks up from the sea bed. */
export function groundSurfaceY(terrain: TerrainMask, x: number): number {
  const ix = Math.max(1, Math.min(WORLD_WIDTH - 2, Math.round(x)));
  let y = Math.min(terrain.height - 2, Math.floor(INITIAL_WATER_LEVEL + 60));
  if (!terrain.isSolid(ix, y)) return terrain.findSurfaceY(ix) ?? INITIAL_WATER_LEVEL;
  while (y > 1 && terrain.isSolid(ix, y - 1)) y--;
  return y;
}

/** Surface under x: from a given height (tower floors, floating slabs) or from the sea bed. */
export function storySurfaceY(terrain: TerrainMask, x: number, fromY?: number): number {
  if (fromY !== undefined) {
    const y = terrain.findSurfaceY(Math.round(x), fromY);
    if (y !== null) return y;
  }
  return groundSurfaceY(terrain, x);
}

/**
 * Story mode rules inside the deterministic simulation. Created by initMatch only when
 * MatchConfig.story is set: it decides when a level ends, owns the props, runs Gloomworm's
 * scripted twists and boss behaviours, and derives stars from what really happened. It only uses
 * the engine's seeded RNG, never the clock or Math.random, so retries and tests replay exactly.
 */
export class StoryRuntime {
  readonly props: StoryProp[] = [];
  readonly marks: StoryMark[] = [];
  /** Bumped whenever something the HUD shows changes (part of the HUD fingerprint). */
  hudVersion = 1;
  /** Radius of light around your worms (0 = the room is lit). */
  darkness = 0;

  private readonly caged = new Map<string, string>();
  private readonly dormant = new Map<string, string>();
  private readonly homeX = new Map<string, { x: number; fromY?: number }>();
  private readonly captiveIds: string[] = [];
  private readonly guestIds = new Set<string>();
  private readonly freedRound = new Map<string, number>();
  private readonly firedTwists = new Set<number>();
  private queuedActions: StoryTwistAction[] = [];
  private roundEndActions: StoryTwistAction[] = [];
  private lastRoundSeen = 0;
  private windMode: 'random' | 'fixed' | 'wild' | 'cycle' = 'random';
  private windValue = 0;
  private windCycle: { values: readonly number[]; lieAtRound?: number } | null = null;
  private waterRise: { perRound: number; maxLevel: number } | null = null;
  private tide: { amplitude: number; high: boolean } | null = null;
  private baseWater: number;
  private targetWater: number;
  private eruption: { count: number; radius: number; damage: number; style: EruptionStyle; nearPlayer: boolean } | null = null;
  private hopSpots: readonly number[] = [];
  private hopIndex = 0;
  private bossSwap = false;
  private stealEvery = 0;
  private readonly stolenCrates = new Map<string, { weapon: WeaponId; ammo: number }>();
  private recovered = 0;
  private shots = 0;
  private breaksThisShot = 0;
  private multiBreak = false;
  private effigiesBroken = 0;
  private cagesBroken = 0;
  private candlesLitTotal = 0;
  private candlesAllLitRound = 0;
  private nextBell = 1;
  private wrongBells = 0;
  private leversPulled = 0;
  private readonly reachedWorms = new Set<string>();
  private flagsTouched = 0;
  private crateGrabbed = false;
  private goldCrateId: string | null = null;
  private readonly storyCrateIds = new Set<string>();
  private cratesCollected = 0;
  private minPlayerHp = Infinity;
  private readonly drownedEnemies = new Set<string>();
  private eruptionKos = 0;
  private propsClearedRound = 0;
  private friendlyFire = false;
  private bossWormId: string | null = null;
  private bossPhase = 1;
  private bossHealed = 0;
  private armorHp = 0;
  private outcome: 'victory' | 'defeat' | null = null;
  private defeatReason: string | undefined;
  private aiWormsCache: WormEntity[] | null = null;
  private readonly rosterWormIds = new Set<string>();
  private readonly revealUntil = new Map<string, number>();
  /** Toxic gas line (world y; worms under it get hurt at the end of the round). */
  gasLevel = Infinity;
  private gasTarget = Infinity;
  private gas: { perRound: number; maxLevel: number; damage: number } | null = null;
  private gasHurt = false;
  private readonly portalCooldown = new Map<string, number>();
  private readonly vipIds = new Set<string>();
  private zoneHeld = 0;
  private bombKos = 0;
  private bombsDue: StoryProp[] = [];
  /** Weightless rooms: fraction of gravity worms feel (undefined = normal). */
  wormGravity: number | undefined = undefined;
  /** Buried fossil of this level (a page of Gloomworm's archive), if it has one. */
  fossil: StoryFossilState | null = null;
  private readonly fossilsFound: string[] = [];
  private erosion: { left: number; right: number; perRound: number } | null = null;
  private glitchEvery = 0;
  private rouletteCount = 0;
  private rouletteWeapons: WeaponId[] = [];
  /** Applause meter: style points from damage, super-effective hits, KOs, ring-outs and combos. */
  hype = 0;
  private readonly hypeMilestones = new Set<number>();
  private readonly koSeen = new Set<string>();
  private combosSeen = 0;
  private turnTimeCap: number | undefined = undefined;
  private nextFlagOrder = 1;
  /** Level traits that never change during a match (checked every fixed step). */
  private hasPortals = false;
  private usesHype = false;
  private hudCache: { key: string; hud: StoryHud } | null = null;
  private goalCheckVersion = 0;
  private readonly lightPool: { x: number; y: number; r: number }[] = [];
  private readonly lightOut: { x: number; y: number; r: number }[] = [];

  constructor(
    private readonly engine: GameEngine,
    readonly level: StoryLevelDef,
    readonly cfg: StoryMatchConfig,
  ) {
    this.baseWater = engine.waterLevel;
    this.targetWater = engine.waterLevel;
  }

  // ==================== SETUP ====================

  /** Spawn point of every worm in config order (player roster, captives/guests, then enemies). */
  static spawnPoints(
    level: StoryLevelDef,
    cfg: StoryMatchConfig,
    teamSizes: readonly number[],
    terrain: TerrainMask,
  ): { x: number; y: number }[] {
    const defs: { x: number; fromY?: number }[] = [];
    const playerSize = teamSizes[0] ?? 0;
    for (let i = 0; i < playerSize; i++) {
      if (i < cfg.rosterCount) {
        const listed = level.playerSpawns[i];
        const lastListed = level.playerSpawns[level.playerSpawns.length - 1] ?? 500;
        defs.push({ x: listed ?? lastListed + (i - level.playerSpawns.length + 1) * 60, fromY: level.playerFromY });
      } else {
        const c = level.captives?.[i - cfg.rosterCount];
        defs.push({ x: c?.x ?? 500, fromY: c?.fromY });
      }
    }
    for (const m of level.enemies?.members ?? []) defs.push({ x: m.x, fromY: m.fromY });
    return defs.map((d) => ({ x: d.x, y: storySurfaceY(terrain, d.x, d.fromY) - WORM_HALF_H - 1 }));
  }

  setup(): void {
    const engine = this.engine;
    const playerTeam = this.playerTeam();
    const enemyHpMul = (this.cfg.bets.includes('thick_shell') ? 1.3 : 1) * (this.cfg.relaxed ? 0.75 : 1);

    if (playerTeam) {
      playerTeam.wormIds.forEach((id, idx) => {
        const worm = engine.wormById.get(id);
        if (!worm) return;
        if (idx < this.cfg.rosterCount) {
          this.rosterWormIds.add(id);
          const frac = this.cfg.rosterHpFrac[idx] ?? 1;
          worm.hp = Math.max(1, Math.round(worm.maxHp * frac));
          worm.displayHp = worm.hp;
          return;
        }
        const captive = this.level.captives?.[idx - this.cfg.rosterCount];
        if (!captive) return;
        if (captive.cageId) {
          this.caged.set(id, captive.cageId);
          this.captiveIds.push(id);
        } else {
          this.guestIds.add(id);
          if (captive.vip) {
            this.vipIds.add(id);
            const hp = Math.max(1, Math.round(worm.maxHp * (captive.hpMul ?? 1)));
            worm.maxHp = hp;
            worm.hp = hp;
            worm.displayHp = hp;
          }
        }
      });
      if (this.level.playerAmmo) this.setAmmo(playerTeam, this.level.playerAmmo);
      for (const w of this.level.playerBanned ?? []) playerTeam.ammo[w] = 0;
      this.ensureWeapon(playerTeam);
    }

    const enemyTeam = this.enemyTeam();
    if (enemyTeam && this.level.enemies?.ammo) this.setAmmo(enemyTeam, this.level.enemies.ammo);
    if (enemyTeam) this.ensureWeapon(enemyTeam);
    enemyTeam?.wormIds.forEach((id, idx) => {
      const worm = engine.wormById.get(id);
      const def = this.level.enemies?.members[idx];
      if (!worm || !def) return;
      const maxHp = Math.max(10, Math.round(worm.maxHp * (def.hpMul ?? 1) * enemyHpMul));
      worm.maxHp = maxHp;
      worm.hp = maxHp;
      worm.displayHp = maxHp;
      if (def.boss) this.bossWormId = id;
      this.homeX.set(id, { x: def.x, fromY: def.fromY });
      if (def.dormant) {
        this.dormant.set(id, def.dormant);
        this.park(worm);
      }
    });
    if (this.level.boss?.armor) this.armorHp = this.level.boss.armor.hp;
    this.applyConsequences();

    for (const def of this.level.props ?? []) {
      const base = PROP_DEFAULTS[def.kind];
      this.props.push({
        id: def.id,
        kind: def.kind,
        x: def.x,
        y: storySurfaceY(engine.terrain, def.x, def.fromY),
        vy: 0,
        hp: def.hp ?? base.hp,
        maxHp: def.hp ?? base.hp,
        radius: base.radius,
        alive: true,
        hidden: Boolean(def.hidden),
        hitFlash: 0,
        lit: false,
        order: def.order,
        label: def.label,
        pair: def.pair,
        timer: def.timer,
      });
    }
    for (const [wormId, cageId] of this.caged) {
      const cage = this.props.find((p) => p.id === cageId);
      if (cage) cage.captiveWormId = wormId;
    }
    this.pinCaptives();

    if (this.level.goldCrate) {
      this.goldCrateId = this.placeCrate(this.level.goldCrate.x, 'rare_weapon', this.level.goldCrate.weaponId, true).id;
    }
    this.placeFossil();
    for (const c of this.level.crates ?? []) {
      const crate = this.placeCrate(c.x, c.kind, c.weaponId, false);
      // Trap crates look like the real ones but never count for a collect objective
      if (c.kind !== 'trap') this.storyCrateIds.add(crate.id);
    }

    if (this.level.weather) {
      engine.weather = this.level.weather;
      engine.nextWeather = this.level.weather;
      engine.weatherTurnsLeft = 99;
    }
    this.darkness = this.level.darkness ?? 0;
    if (this.level.gravity !== undefined && this.level.gravity !== 1) this.wormGravity = this.level.gravity;
    if (this.level.turnTimeCap) this.turnTimeCap = this.level.turnTimeCap;
    this.hasPortals = this.props.some((p) => p.kind === 'portal');
    this.usesHype =
      this.level.objectives.some((o) => o.kind === 'hype') ||
      this.level.stars.some((st) => st.kind === 'hype') ||
      Boolean(this.level.boss?.hypeGate) ||
      (this.level.twists ?? []).some((t) => 'hype' in t.trigger);
    if (this.level.initialWind !== undefined) {
      this.windMode = 'fixed';
      this.windValue = this.level.initialWind;
    } else if (this.cfg.bets.includes('wild_wind')) {
      this.windMode = 'wild';
    }
  }

  private setAmmo(team: TeamState, ammo: Partial<Record<WeaponId, number>>): void {
    for (const k of Object.keys(team.ammo) as WeaponId[]) team.ammo[k] = 0;
    for (const [k, v] of Object.entries(ammo)) {
      if (v !== undefined) team.ammo[k as WeaponId] = v;
    }
  }

  private ensureWeapon(team: TeamState): void {
    if ((team.ammo[team.selectedWeapon] ?? 0) > 0) return;
    const usable = WEAPONS.find((w) => (team.ammo[w.id] ?? 0) > 0 && w.unlockTurn <= 1);
    if (usable) team.selectedWeapon = usable.id;
  }

  private placeCrate(x: number, kind: CrateEntity['kind'], weaponId: WeaponId | undefined, risky: boolean): CrateEntity {
    const crate: CrateEntity = {
      id: this.engine.nextId('crate'),
      kind,
      x,
      y: groundSurfaceY(this.engine.terrain, x) - 30,
      vy: 0,
      grounded: false,
      parachute: false,
      rewardWeaponId: weaponId,
      alive: true,
      bobPhase: 0,
      risky,
      spawnedRound: 0,
    };
    this.engine.crates.push(crate);
    return crate;
  }

  private park(worm: WormEntity): void {
    worm.x = PARK_X;
    worm.y = PARK_Y;
    worm.prevX = PARK_X;
    worm.prevY = PARK_Y;
    worm.vx = 0;
    worm.vy = 0;
    worm.grounded = true;
  }

  // ==================== QUERIES ====================

  isCaged(wormId: string): boolean {
    return this.caged.has(wormId);
  }

  /** Out of play: caged prisoners and reinforcements still waiting off the map. */
  isBenched(wormId: string): boolean {
    return this.caged.has(wormId) || this.dormant.has(wormId);
  }

  isBoss(wormId: string): boolean {
    return wormId === this.bossWormId;
  }

  isVip(wormId: string): boolean {
    return this.vipIds.has(wormId);
  }

  /** Rounds the zone has been held so far (for the zone ring). */
  get zoneRounds(): number {
    return this.zoneHeld;
  }

  visualScale(wormId: string): number {
    return wormId === this.bossWormId ? BOSS_VISUAL_SCALE : 1;
  }

  bossShieldActive(): boolean {
    return this.bossWormId !== null && this.bossPhase === 1 && Boolean(this.level.boss?.shield);
  }

  bossArmorActive(): boolean {
    return this.armorHp > 0;
  }

  /** The AI never aims at a prisoner nor at a reinforcement that has not arrived. */
  aiVisibleWorms(worms: WormEntity[]): WormEntity[] {
    const benched = this.caged.size + this.dormant.size;
    if (benched === 0) return worms;
    if (!this.aiWormsCache || this.aiWormsCache.length + benched !== worms.length) {
      this.aiWormsCache = worms.filter((w) => !this.isBenched(w.id));
    }
    return this.aiWormsCache;
  }

  /**
   * Objective crates and the crates hiding your stolen weapons are yours alone: an enemy that
   * walks or is knocked onto one leaves it there (otherwise one shove could lose the level).
   */
  canPickCrate(crate: CrateEntity, worm: WormEntity): boolean {
    if (!this.storyCrateIds.has(crate.id) && !this.stolenCrates.has(crate.id)) return true;
    return this.isPlayerWorm(worm);
  }

  /** Crates the enemy AI may walk to (never your objective crates nor your stolen weapons). */
  aiVisibleCrates(crates: CrateEntity[], teamId: string): CrateEntity[] {
    if (teamId === STORY_PLAYER_TEAM_ID || (this.storyCrateIds.size === 0 && this.stolenCrates.size === 0)) return crates;
    return crates.filter((c) => !this.storyCrateIds.has(c.id) && !this.stolenCrates.has(c.id));
  }

  /** Light sources of a dark room, in world units (your worms, lit candles, shots, revealed foes). */
  lightSources(): readonly { x: number; y: number; r: number }[] {
    const out = this.lightOut;
    out.length = 0;
    if (this.darkness <= 0) return out;
    const engine = this.engine;
    let n = 0;
    const push = (x: number, y: number, r: number) => {
      // Called every rendered frame in dark rooms: reuse pooled objects, no garbage per frame
      let l = this.lightPool[n];
      if (!l) {
        l = { x: 0, y: 0, r: 0 };
        this.lightPool[n] = l;
      }
      l.x = x;
      l.y = y;
      l.r = r;
      out.push(l);
      n++;
    };
    for (const w of engine.worms) {
      if (!w.alive || this.isBenched(w.id)) continue;
      if (this.isPlayerWorm(w)) push(w.x, w.y, this.darkness);
      else if ((this.revealUntil.get(w.id) ?? 0) > engine.elapsedTime || w.hurtTimer > 0) push(w.x, w.y, 95);
      else if (w.id === this.bossWormId) push(w.x, w.y, 60);
    }
    for (const p of this.props) if (p.kind === 'candle' && p.lit && p.alive) push(p.x, p.y - 20, 330);
    for (const p of engine.projectiles) if (p.alive) push(p.x, p.y, 80);
    return out;
  }


  private playerTeam(): TeamState | undefined {
    return this.engine.teams.find((t) => t.id === STORY_PLAYER_TEAM_ID);
  }

  private enemyTeam(): TeamState | undefined {
    return this.engine.teams.find((t) => t.id !== STORY_PLAYER_TEAM_ID);
  }

  private isPlayerWorm(w: WormEntity): boolean {
    return w.teamId === STORY_PLAYER_TEAM_ID;
  }

  private freePlayerWorms(): WormEntity[] {
    return this.engine.worms.filter((w) => this.isPlayerWorm(w) && w.alive && w.hp > 0 && !this.isBenched(w.id));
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
      for (const a of actions) this.runAction(a, false);
    }
    if (this.windMode === 'fixed' || this.windMode === 'cycle') {
      engine.wind = this.windValue;
    } else if (this.windMode === 'wild') {
      const sign = engine.rng.chance(0.5) ? 1 : -1;
      engine.wind = sign * engine.rng.int(70, 100);
    }
    this.hudVersion++;
    // A level decided between turns (survival, round limit) ends right here
    if (this.evaluate()) engine.turnMachine.transitionTo('VICTORY_CHECK', 0);
  }

  private startRound(round: number): void {
    if (round === 1) this.sayRemembered();
    // Rising water and tides move first so a twist that starts them this round adds one step
    if (this.waterRise && round > 1) this.raiseWater();
    if (this.tide && round > 1) {
      this.tide.high = !this.tide.high;
      this.applyTide();
    }
    if (this.windCycle) this.applyWindCycle(round);
    this.fireTwists((t) => 'round' in t && t.round === round, true);
    if (round === STORY_BOREDOM_ROUND && this.level.enemies) {
      if (this.waterRise) {
        this.waterRise = { perRound: Math.max(this.waterRise.perRound, 30), maxLevel: 300 };
      } else {
        this.runAction({ kind: 'water_rise', perRound: 30, maxLevel: 300 }, true);
      }
      this.runAction({ kind: 'banner', text: '¡GLOOMWORM SE ABURRE: EL AGUA SUBE!', color: DANGER }, true);
      this.say('Me aburro más que en una junta de vecinos un domingo. ¡A tomar por culo, abro el grifo y a nadar todos!');
    }
    if (this.gas && round > 1) this.raiseGas();
    for (const bomb of this.props) {
      if (bomb.kind !== 'bomb' || !bomb.alive || bomb.hidden || bomb.timer === undefined || bomb.lit) continue;
      bomb.timer -= 1;
      if (bomb.timer <= 0) {
        bomb.lit = true;
        this.bombsDue.push(bomb);
        this.engine.bannerText = '¡UNA BOMBA ESTALLA AL FINAL DE LA RONDA!';
        this.engine.bannerColor = DANGER;
      }
    }
    this.healBossFromSprouts();
    if (this.hopSpots.length > 0 && round > 1) this.hopBoss();
    if (this.bossSwap && round > 1) this.swapBoss();
    if (this.stealEvery > 0 && round > 1 && round % this.stealEvery === 0) this.stealWeapon();
    if (this.glitchEvery > 0 && round > 1 && round % this.glitchEvery === 0) this.glitchAll();
    if (this.rouletteCount > 0) this.spinRoulette();
    if (this.eruption && !this.marks.some((m) => ERUPTION_STYLES.has(m.style))) this.markEruptions();
    this.markTurrets();
    if (this.level.roundLimit && round > this.level.roundLimit && !this.outcome) {
      this.outcome = 'defeat';
      this.defeatReason = 'Se acabaron las rondas';
    }
  }

  /** DAMAGE_RESOLUTION of each turn: the end of the round blows up the marked spots. */
  onTurnEnd(): void {
    const team = this.engine.getActiveTeam();
    const lastOfRound = !this.level.enemies || team?.id !== STORY_PLAYER_TEAM_ID;
    if (!lastOfRound) return;
    const end = this.roundEndActions;
    this.roundEndActions = [];
    for (const a of end) this.runAction(a, true);
    if (this.marks.some((m) => m.style !== 'hop')) this.detonateMarks();
    const due = this.bombsDue;
    this.bombsDue = [];
    for (const bomb of due) this.explodeBomb(bomb);
    this.hurtWithGas();
    this.healSprings();
    this.erode();
    this.scoreZone();
  }

  private markTurrets(): void {
    const targets = this.freePlayerWorms();
    for (const turret of this.props) {
      if (turret.kind !== 'turret' || !turret.alive || turret.hidden) continue;
      if (this.marks.some((m) => m.owner === turret.id)) continue;
      let best: WormEntity | null = null;
      let bestD = TURRET_RANGE;
      for (const w of targets) {
        const d = Math.hypot(w.x - turret.x, w.y - turret.y);
        if (d < bestD) {
          best = w;
          bestD = d;
        }
      }
      if (!best) continue;
      this.marks.push({ x: best.x, y: groundSurfaceY(this.engine.terrain, best.x), r: 48, style: 'turret', dmg: TURRET_DAMAGE, owner: turret.id });
      this.hudVersion++;
    }
  }

  private healSprings(): void {
    const engine = this.engine;
    for (const spring of this.props) {
      if (spring.kind !== 'spring' || !spring.alive || spring.hidden) continue;
      for (const w of engine.worms) {
        if (!w.alive || w.hp <= 0 || this.isBenched(w.id)) continue;
        if (Math.abs(w.x - spring.x) > spring.radius || Math.abs(w.y - (spring.y - 16)) > 50) continue;
        const heal = Math.min(SPRING_HEAL, w.maxHp - w.hp);
        if (heal <= 0) continue;
        w.hp += heal;
        engine.emitFloatingText(w.x, w.y - 34, `+${heal} Manantial`, '#5EEAD4', 1);
        engine.emitEvent({ type: 'heal_pulse', x: spring.x, y: spring.y - 10, radius: spring.radius });
      }
    }
  }

  /** The board comes apart from its edges: a trench is blasted on each side every round. */
  private erode(): void {
    const e = this.erosion;
    if (!e) return;
    e.left = Math.min(WORLD_WIDTH / 2 - 150, e.left + e.perRound);
    e.right = Math.max(WORLD_WIDTH / 2 + 150, e.right - e.perRound);
    // One straight trench per side (a single carve and a single repaint each) instead of a
    // column of circular blasts: ~30 explosions per round used to stall the frame for 10-20 ms.
    const engine = this.engine;
    const host = engine.getWeaponHost();
    const top = 160;
    const bottom = INITIAL_WATER_LEVEL + 40;
    const radius = 38;
    for (const x of [e.left, e.right]) {
      engine.terrain.carveBeam(x, top, x, bottom, radius);
      host.onTerrainBeamCarved(x, top, x, bottom, radius, false);
      const ground = groundSurfaceY(engine.terrain, x + (x < WORLD_WIDTH / 2 ? radius + 4 : -radius - 4));
      for (const y of [ground - 10, ground + 60]) {
        engine.emitEvent({ type: 'explosion', x, y, radius: 34, attackType: 'rock', material: 1 });
      }
      for (const w of engine.worms) {
        if (!w.alive || w.hp <= 0 || this.isBenched(w.id) || Math.abs(w.x - x) > radius + 16) continue;
        w.hp = Math.max(0, w.hp - 8);
        w.vx += (w.x < x ? -1 : 1) * 160;
        w.vy -= 120;
        w.grounded = false;
        w.hurtTimer = 0.4;
        engine.emitFloatingText(w.x, w.y - 30, '-8 Derrumbe', '#FDA4AF', 0.9);
      }
    }
    engine.camera.triggerShake(8, 0.4);
    this.hudVersion++;
  }

  /** Next edges the board will lose (for the warning stripes). */
  erosionNext(): { left: number; right: number } | null {
    const e = this.erosion;
    if (!e) return null;
    return { left: e.left + e.perRound, right: e.right - e.perRound };
  }

  private glitchAll(): void {
    const engine = this.engine;
    const worms = engine.worms.filter((w) => w.alive && w.hp > 0 && !this.isBenched(w.id));
    for (const w of worms) {
      let x = w.x;
      for (let tries = 0; tries < 20; tries++) {
        const cand = engine.rng.range(260, WORLD_WIDTH - 260);
        if (groundSurfaceY(engine.terrain, cand) < engine.waterLevel - 70 && groundSurfaceY(engine.terrain, cand) < (Number.isFinite(this.gasLevel) ? this.gasLevel - 40 : Infinity)) {
          x = cand;
          break;
        }
      }
      this.relocateWorm(w, x);
    }
    engine.bannerText = '¡GLITCH! TODOS CAMBIAN DE SITIO';
    engine.bannerColor = '#22D3EE';
    engine.emitEvent({ type: 'story_twist', text: 'glitch' });
    this.say('¡Lagazo del servidor! El fragmento os ha barajado a todos como cartas de mus. Mira dónde has caído antes de tirar.');
  }

  private spinRoulette(): void {
    const engine = this.engine;
    const team = this.playerTeam();
    if (!team) return;
    const pool = WEAPONS.filter((w) => w.id !== 'iron_tail' && w.id !== 'flamethrower' && (w.baseDamage > 0 || w.id === 'teleport' || w.id === 'vine_whip'));
    const picked: WeaponId[] = [];
    while (picked.length < Math.min(this.rouletteCount, pool.length)) {
      const w = pool[engine.rng.int(0, pool.length - 1)].id;
      if (!picked.includes(w)) picked.push(w);
    }
    const ammo: Partial<Record<WeaponId, number>> = { iron_tail: Infinity };
    for (const w of picked) ammo[w] = 1;
    this.setAmmo(team, ammo);
    team.selectedWeapon = picked[0] ?? 'iron_tail';
    this.rouletteWeapons = picked;
    engine.cachedAmmoRef = null;
    engine.cachedAmmoKey = '';
    engine.emitFloatingText(engine.getActiveWorm()?.x ?? 1200, (engine.getActiveWorm()?.y ?? 500) - 70, `Ruleta: ${picked.map((w) => getWeaponById(w).name).join(' · ')}`, '#FACC15', 1.1);
  }

  private raiseGas(): void {
    if (!this.gas) return;
    this.gasTarget = Math.max(this.gas.maxLevel, this.gasTarget - this.gas.perRound);
  }

  private hurtWithGas(): void {
    if (!this.gas) return;
    const engine = this.engine;
    for (const w of engine.worms) {
      if (!w.alive || w.hp <= 0 || this.isBenched(w.id) || w.y < this.gasLevel - 6) continue;
      w.hp = Math.max(0, w.hp - this.gas.damage);
      w.hurtTimer = 0.4;
      if (this.isPlayerWorm(w)) this.gasHurt = true;
      engine.emitFloatingText(w.x, w.y - 34, `-${this.gas.damage} Gas`, '#C084FC', 1);
    }
  }

  private scoreZone(): void {
    const zone = this.props.find((p) => p.kind === 'zone' && p.alive);
    if (!zone) return;
    const inside = (w: WormEntity) => w.alive && w.hp > 0 && !this.isBenched(w.id) && Math.hypot(w.x - zone.x, w.y - (zone.y - 20)) <= zone.radius;
    const mine = this.engine.worms.some((w) => this.isPlayerWorm(w) && inside(w));
    const theirs = this.engine.worms.some((w) => !this.isPlayerWorm(w) && inside(w));
    if (mine && !theirs) {
      this.zoneHeld += 1;
      this.engine.emitFloatingText(zone.x, zone.y - 70, `¡Zona tuya! ${this.zoneHeld}`, '#4ADE80', 1.3);
    } else if (theirs && !mine && this.zoneHeld > 0) {
      this.zoneHeld -= 1;
      this.engine.emitFloatingText(zone.x, zone.y - 70, '¡Te la quitan!', DANGER, 1.3);
    } else if (mine && theirs) {
      this.engine.emitFloatingText(zone.x, zone.y - 70, 'Zona disputada', '#FACC15', 1.1);
    }
    zone.lit = mine && !theirs;
    this.hudVersion++;
  }

  private explodeBomb(bomb: StoryProp): void {
    if (!bomb.alive) return;
    bomb.alive = false;
    const engine = this.engine;
    const before = engine.worms.filter((w) => !this.isPlayerWorm(w) && w.alive && w.hp > 0).map((w) => w.id);
    engine.emitEvent({ type: 'story_prop_break', x: bomb.x, y: bomb.y - 14, text: 'bomb' });
    this.blast(bomb.x, bomb.y - 10, BOMB_RADIUS, BOMB_DAMAGE);
    engine.camera.triggerShake(11, 0.5);
    this.bombKos += before.filter((id) => {
      const w = engine.wormById.get(id);
      return !w || !w.alive || w.hp <= 0;
    }).length;
    this.hudVersion++;
  }

  private updatePortals(): void {
    const engine = this.engine;
    for (const portal of this.props) {
      if (portal.kind !== 'portal' || !portal.alive || !portal.pair) continue;
      const exit = this.props.find((p) => p.id === portal.pair);
      if (!exit) continue;
      for (const w of engine.worms) {
        if (!w.alive || w.hp <= 0 || this.isBenched(w.id)) continue;
        if ((this.portalCooldown.get(w.id) ?? 0) > engine.elapsedTime) continue;
        if (Math.abs(w.x - portal.x) > 22 || Math.abs(w.y - (portal.y - 18)) > 30) continue;
        this.portalCooldown.set(w.id, engine.elapsedTime + 2);
        // Land beside the exit (toward the middle of the map) so you never bounce straight back
        const side = exit.x < WORLD_WIDTH / 2 ? 1 : -1;
        this.relocateWorm(w, exit.x + side * 40, exit.y - 40);
        engine.emitFloatingText(w.x, w.y - 40, '¡Portal!', '#22D3EE', 1);
      }
    }
  }

  /** Every fixed step, after worms moved. */
  update(dt: number): void {
    const engine = this.engine;
    if (this.gasLevel > this.gasTarget) this.gasLevel = Math.max(this.gasTarget, this.gasLevel - WATER_SPEED * dt);
    if (this.hasPortals) this.updatePortals();
    if (engine.waterLevel > this.targetWater) {
      engine.waterLevel = Math.max(this.targetWater, engine.waterLevel - WATER_SPEED * dt);
    } else if (engine.waterLevel < this.targetWater) {
      engine.waterLevel = Math.min(this.targetWater, engine.waterLevel + WATER_SPEED * dt);
    }

    for (const prop of this.props) {
      if (prop.hitFlash > 0) prop.hitFlash = Math.max(0, prop.hitFlash - dt);
      if (!prop.alive || prop.hidden) continue;
      this.settleProp(prop, dt);
      if (prop.kind === 'flag') this.checkFlag(prop);
    }
    if (this.fossil && !this.fossil.found) this.checkFossil();
    this.pinCaptives();
    for (const id of this.dormant.keys()) {
      const w = engine.wormById.get(id);
      if (w) this.park(w);
    }

    for (const w of engine.worms) {
      if (this.isPlayerWorm(w)) {
        if (w.alive && !this.caged.has(w.id) && w.hp < this.minPlayerHp) this.minPlayerHp = w.hp;
      } else if (!w.alive && w.drowned && !this.drownedEnemies.has(w.id)) {
        this.drownedEnemies.add(w.id);
        this.hudVersion++;
      }
    }

    if (this.levelUsesHype()) {
      for (const w of engine.worms) {
        if (this.isPlayerWorm(w) || w.alive || this.koSeen.has(w.id)) continue;
        this.koSeen.add(w.id);
        this.addHype(w.drowned ? 55 : 35);
      }
      if (engine.combosTriggered > this.combosSeen) {
        this.addHype((engine.combosTriggered - this.combosSeen) * 30);
        this.combosSeen = engine.combosTriggered;
      }
    }

    // Every active foe down but reinforcements waiting: they come now, never a stalled room
    if (
      this.dormant.size > 0 &&
      !engine.worms.some((w) => !this.isPlayerWorm(w) && w.alive && w.hp > 0 && !this.dormant.has(w.id))
    ) {
      const group = [...this.dormant.values()][0];
      this.wakeGroup(group);
      this.say('¿Creías que eran todos? Qué pardillo, ahí llega la segunda tanda de becarios.');
    }

    const clearStar = this.level.stars.find((s) => s.kind === 'props_before_round');
    if (clearStar && clearStar.kind === 'props_before_round' && !this.propsClearedRound) {
      if (!this.props.some((p) => p.kind === clearStar.prop && p.alive)) this.propsClearedRound = this.round;
    }

    this.updateBossPhase();

    // A goal reached on foot (a flag, a crate, the escort) ends the level at once: puzzles
    // without a clock have no other way to close the turn, and firing just to finish would
    // cost the "no shots" star. Checked only when something the HUD shows has changed.
    if (this.hudVersion !== this.goalCheckVersion && engine.turnMachine.phase === 'PLAYER_CONTROL') {
      this.goalCheckVersion = this.hudVersion;
      if (!this.outcome && this.level.objectives.every((o) => this.objectiveDone(o)) && this.evaluate()) {
        engine.turnMachine.transitionTo('VICTORY_CHECK', 0);
      }
    }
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
      if (BREAKABLE.has(prop.kind)) {
        this.breakProp(prop, 'sunk');
      } else {
        // A flag, candle, bell or lever never sinks for good: back to the nearest dry ground
        prop.y = groundSurfaceY(terrain, prop.x);
        prop.vy = 0;
        if (prop.y >= this.engine.waterLevel) prop.y = this.engine.waterLevel - 2;
      }
    }
  }

  private checkFlag(flag: StoryProp): void {
    // Race courses: numbered flags only count in order
    if (flag.order !== undefined && flag.order !== this.nextFlagOrder && !flag.lit) return;
    // Runs every fixed step: walk the worms directly instead of allocating a filtered list
    for (const w of this.engine.worms) {
      if (!w.alive || w.hp <= 0 || !this.isPlayerWorm(w) || this.isBenched(w.id)) continue;
      if (Math.abs(w.x - flag.x) > 34 || Math.abs(w.y - (flag.y - 16)) > 40) continue;
      if (flag.lit && this.reachedWorms.has(w.id)) continue;
      const firstTouch = !flag.lit;
      if (firstTouch && flag.order !== undefined) {
        this.nextFlagOrder += 1;
        this.addHype(20);
      }
      if (firstTouch) {
        flag.lit = true;
        this.flagsTouched += 1;
        this.engine.emitFloatingText(flag.x, flag.y - 70, flag.label ? `¡${flag.label}!` : '¡Meta!', '#FACC15', 1.3);
        this.engine.emitEvent({ type: 'story_prop_break', x: flag.x, y: flag.y - 40, text: 'flag' });
        this.fireTwists((t) => 'flagsReached' in t && t.flagsReached === this.flagsTouched, false);
      }
      if (!this.reachedWorms.has(w.id)) {
        this.reachedWorms.add(w.id);
        if (!firstTouch) this.engine.emitFloatingText(w.x, w.y - 40, '¡Ha llegado!', '#FACC15', 1);
      }
      // Only on a real change: a worm standing on a flag used to bump the HUD every step
      this.hudVersion++;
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
        engine.emitFloatingText(cage.x, engine.waterLevel - 40, `${worm.name} se ha ahogado`, DANGER, 1.15);
        this.say(`¡Oh Dios mío, se ha ahogado ${worm.name}! Qué drama… bueno, un finiquito menos que pagar.`);
        this.hudVersion++;
      }
    }
  }

  onBlast(cx: number, cy: number, radius: number, damage: number, attackType?: ProjectileEntity['type'] | 'neutral_mine'): void {
    if (this.props.length === 0 || radius <= 0) return;
    let bellHandled = false;
    // Nearest first, so one blast rings at most the closest bell
    const order = [...this.props].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    for (const prop of order) {
      if (!prop.alive || prop.hidden) continue;
      const centerY = prop.y - prop.radius;
      const reach = radius + prop.radius;
      const d = Math.hypot(prop.x - cx, centerY - cy);
      if (d > reach) continue;
      if (INERT.has(prop.kind)) continue;
      prop.hitFlash = 0.25;
      this.hudVersion++;
      if (prop.kind === 'bomb') {
        // Chain reaction: a hit bomb blows up at once (it may set off its neighbours)
        this.explodeBomb(prop);
        continue;
      }
      if (prop.kind === 'candle') {
        if (attackType === 'fire' && !prop.lit) this.lightCandle(prop);
        else if (!prop.lit) this.engine.emitFloatingText(prop.x, centerY - 30, 'Solo el Fuego la enciende', '#FDBA74', 0.85);
        continue;
      }
      if (prop.kind === 'bell') {
        if (!bellHandled && !prop.lit) {
          bellHandled = true;
          this.ringBell(prop);
        }
        continue;
      }
      if (prop.kind === 'lever') {
        if (!prop.lit) this.pullLever(prop);
        continue;
      }
      const dmg = Math.max(10, Math.round(damage * (1 - 0.4 * (d / reach))));
      prop.hp -= dmg;
      if (prop.hp <= 0) this.breakProp(prop, 'hit');
      else this.engine.emitFloatingText(prop.x, centerY - 26, `-${dmg}`, '#FDE68A', 0.9);
    }
  }

  onWeaponFired(teamId: string, wormId?: string): void {
    if (wormId) this.revealUntil.set(wormId, this.engine.elapsedTime + 3);
    if (teamId !== STORY_PLAYER_TEAM_ID) return;
    this.shots += 1;
    this.breaksThisShot = 0;
    this.hudVersion++;
  }

  /** Every hit that lands: tracks friendly fire for the mirror room. */
  onHit(target: WormEntity, attackerTeamId: string | undefined, damage: number, category?: BlastHitResult['effectivenessCategory']): void {
    if (damage > 0 && attackerTeamId === STORY_PLAYER_TEAM_ID && this.isPlayerWorm(target) && target.id !== this.engine.activeWormId) {
      this.friendlyFire = true;
    }
    if (damage <= 0) return;
    if (attackerTeamId === STORY_PLAYER_TEAM_ID && !this.isPlayerWorm(target)) {
      this.addHype(damage * (category === 'super' ? 1.6 : 1));
    } else if (attackerTeamId && attackerTeamId !== STORY_PLAYER_TEAM_ID && this.isPlayerWorm(target)) {
      this.addHype(-damage * 0.5);
    }
  }

  /** Turn timer cap of fast rounds ("turnos exprés"), applied when a turn starts. */
  onPlayerControl(): void {
    if (this.turnTimeCap && this.engine.turnMachine.turnTimer > this.turnTimeCap) {
      this.engine.turnMachine.turnTimer = this.turnTimeCap;
    }
  }

  private addHype(amount: number): void {
    if (!this.levelUsesHype()) return;
    const before = this.hype;
    this.hype = Math.max(0, Math.round(this.hype + amount));
    if (Math.floor(this.hype / 10) !== Math.floor(before / 10)) this.hudVersion++;
    if (this.hype > before) {
      const twists: readonly StoryTwistDef[] = this.level.twists ?? [];
      for (const t of twists) {
        if ('hype' in t.trigger && this.hype >= t.trigger.hype && !this.hypeMilestones.has(t.trigger.hype)) {
          this.hypeMilestones.add(t.trigger.hype);
          const target = t.trigger.hype;
          this.fireTwists((tr) => 'hype' in tr && tr.hype === target, false);
        }
      }
      const gate = this.level.boss?.hypeGate;
      if (gate && before < gate && this.hype >= gate) {
        this.engine.bannerText = '¡EL PÚBLICO ESTÁ CONTIGO!';
        this.engine.bannerColor = '#FACC15';
        this.engine.emitEvent({ type: 'story_twist', text: 'hype' });
        this.say('¡La grada se ha vuelto loca contigo! Ya se le acabó el blindaje de estrella, ¡dale duro!');
      }
    }
  }

  private levelUsesHype(): boolean {
    return this.usesHype;
  }

  onCratePicked(crate: CrateEntity, worm: WormEntity): void {
    const player = this.isPlayerWorm(worm);
    if (crate.id === this.goldCrateId) {
      this.goldCrateId = null;
      if (player) {
        this.crateGrabbed = true;
        this.say('¡Eh, chorizo, esa caja dorada era pa mi cuñado! ¡Devuelve la Súper Pokéball, maleducado!');
      } else {
        this.say('La caja dorada pa mis chicos del polígono. Igual que los pisos en Madrid: el que llega tarde se jode.');
      }
    }
    if (this.storyCrateIds.has(crate.id)) {
      this.storyCrateIds.delete(crate.id);
      if (player) {
        this.cratesCollected += 1;
        this.engine.emitFloatingText(worm.x, worm.y - 56, `Cajas: ${this.cratesCollected}`, '#FACC15', 1.1);
      }
    }
    const stolen = this.stolenCrates.get(crate.id);
    if (stolen) {
      this.stolenCrates.delete(crate.id);
      const team = this.engine.teamById.get(worm.teamId);
      if (player && team) {
        team.ammo[stolen.weapon] = stolen.ammo;
        this.recovered += 1;
        this.engine.emitFloatingText(worm.x, worm.y - 56, `¡Recuperas ${getWeaponById(stolen.weapon).name}!`, '#4ADE80', 1.2);
        this.say('¡Eh, suelta eso, chorizo! Bueno, era tuyo… ¡pero ya lo había puesto en Wallapop!');
      }
    }
    this.hudVersion++;
  }

  /**
   * The guardian is heavy (a third of the knockback). In phase 1 a shield lets only
   * super-effective hits through; armour soaks everything and only some types chip it away.
   */
  filterHit(target: WormEntity, hit: BlastHitResult, attackType?: ProjectileEntity['type'] | 'neutral_mine'): BlastHitResult {
    if (target.id !== this.bossWormId) return hit;
    const heavy = { ...hit, knockbackVx: hit.knockbackVx * 0.33, knockbackVy: hit.knockbackVy * 0.33 };
    if (hit.damage <= 0) return heavy;
    const gate = this.level.boss?.hypeGate;
    // The gate only holds while there is someone else to impress (never a stalled fight)
    const others = this.engine.worms.some((w) => !this.isPlayerWorm(w) && w.alive && w.hp > 0 && w.id !== this.bossWormId && !this.isBenched(w.id));
    if (gate && this.hype < gate && others) {
      this.engine.emitFloatingText(target.x, target.y - 52, '¡El público aún no está contigo!', '#FDE68A', 1.05);
      this.engine.emitEvent({ type: 'shield_block', x: target.x, y: target.y, wormId: target.id });
      this.hudVersion++;
      return { ...heavy, damage: 0, appliedStatus: null };
    }
    const armor = this.level.boss?.armor;
    if (armor && this.armorHp > 0) {
      if (attackType && armor.types.includes(attackType as ElementType)) {
        const chip = Math.min(this.armorHp, hit.damage);
        this.armorHp -= chip;
        this.engine.emitFloatingText(target.x, target.y - 52, `-${chip} armadura`, '#7DD3FC', 1.1);
        if (this.armorHp <= 0) {
          this.engine.emitEvent({ type: 'story_prop_break', x: target.x, y: target.y - 20, text: 'armor' });
          this.fireTwists((t) => 'armorBroken' in t, false);
        }
      } else {
        this.engine.emitFloatingText(target.x, target.y - 52, '¡La armadura lo para!', '#FDBA74', 1.1);
        this.engine.emitEvent({ type: 'shield_block', x: target.x, y: target.y, wormId: target.id });
      }
      this.hudVersion++;
      return { ...heavy, damage: 0, appliedStatus: null };
    }
    if (!this.bossShieldActive() || hit.effectivenessCategory === 'super') return heavy;
    this.engine.emitFloatingText(target.x, target.y - 48, '¡La coraza lo bloquea!', '#86EFAC', 1.15);
    this.engine.emitEvent({ type: 'shield_block', x: target.x, y: target.y, wormId: target.id });
    return { ...heavy, damage: 0, knockbackVx: hit.knockbackVx * 0.15, knockbackVy: hit.knockbackVy * 0.15, appliedStatus: null };
  }

  /**
   * A guardian knocked into the sea would end the fight early. Gloomworm fishes it out
   * instead: back on its ground, minus 15% of its max HP.
   */
  rescueBossFromWater(worm: WormEntity): boolean {
    if (worm.id !== this.bossWormId || !worm.alive) return false;
    const engine = this.engine;
    const relocate = (this.level.twists ?? []).flatMap((t) => t.actions).find((a) => a.kind === 'boss_relocate');
    const home = this.hopSpots.length > 0
      ? this.hopSpots[(this.hopIndex + this.hopSpots.length - 1) % this.hopSpots.length]
      : this.bossPhase >= 2 && relocate && relocate.kind === 'boss_relocate'
        ? relocate.x
        : undefined;
    const homeDef = this.homeX.get(worm.id);
    const x = home ?? homeDef?.x ?? worm.x;
    const penalty = Math.round(worm.maxHp * 0.15);
    // A lethal penalty or no dry ground left anywhere: this time the guardian really drowns
    const spot = worm.hp - penalty > 0 ? this.rescueSpot(worm, x, home === undefined ? homeDef?.fromY : undefined) : null;
    if (!spot) return false;
    engine.emitEvent({ type: 'splash', x: worm.x, y: engine.waterLevel, intensity: 1.2 });
    worm.hp -= penalty;
    this.relocateWorm(worm, spot.x, spot.fromY);
    worm.status.burnTurns = 0;
    engine.emitFloatingText(worm.x, worm.y - 52, `-${penalty} ¡Rescatado por Gloomworm!`, GLOOM_COLOR, 1.15);
    this.say('¿Creías que se iba a ahogar? Lo he sacado yo con la grúa en B… aunque el golpe sí le ha escocido.');
    this.hudVersion++;
    return true;
  }

  /**
   * Dry ground for a fished-out guardian: its home, else its jump spots or its crew's posts,
   * else the nearest dry ground (its floating slab may have been blown away), never on a worm.
   */
  private rescueSpot(boss: WormEntity, x: number, fromY?: number): { x: number; fromY?: number } | null {
    const dryLine = Math.min(this.engine.waterLevel, this.targetWater) - 30;
    const free = (cx: number) =>
      !this.engine.worms.some((w) => w.id !== boss.id && w.alive && w.hp > 0 && !this.isBenched(w.id) && Math.abs(w.x - cx) < 30);
    const ok = (c: { x: number; fromY?: number }) => this.landingY(c.x, c.fromY) < dryLine && free(c.x);
    const listed = [{ x, fromY }, ...this.hopSpots.map((hx) => ({ x: hx })), ...this.homeX.values()];
    const found = listed.find(ok);
    if (found) return found;
    for (let d = 40; d < WORLD_WIDTH; d += 40) {
      for (const cx of [x - d, x + d]) {
        if (cx > 60 && cx < WORLD_WIDTH - 60 && ok({ x: cx })) return { x: cx };
      }
    }
    return null;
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
          const freeLine = CAPTIVE_FREE_LINES[worm.skinId] ?? '¡Por fin fuera de esa jaula del chino! ¡A por ellos, cabrones!';
          engine.emitFloatingText(worm.x, worm.y - 44, `¡${worm.name} es libre!`, '#4ADE80', 1.3);
          engine.spawnSpeechBubble(worm, freeLine, 2.8, '#4ADE80');
          engine.pushLog(`¡${worm.name} ha reventado la jaula y se une al jaleo!`);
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
    } else if (prop.kind === 'bellows') {
      engine.emitFloatingText(prop.x, prop.y - 50, '¡Fuelle reventado!', '#FB923C', 1.15);
    } else if (prop.kind === 'turret') {
      engine.emitFloatingText(prop.x, prop.y - 50, '¡Torreta destruida!', '#FDE68A', 1.15);
      for (let i = this.marks.length - 1; i >= 0; i--) if (this.marks[i].owner === prop.id) this.marks.splice(i, 1);
    }
    this.hudVersion++;
  }

  private lightCandle(prop: StoryProp): void {
    prop.lit = true;
    this.candlesLitTotal += 1;
    const candles = this.props.filter((p) => p.kind === 'candle' && p.alive);
    if (candles.every((c) => c.lit) && !this.candlesAllLitRound) this.candlesAllLitRound = this.round;
    this.engine.emitFloatingText(prop.x, prop.y - 46, '¡Vela encendida!', '#FDBA74', 1.15);
    this.engine.emitEvent({ type: 'story_twist', x: prop.x, y: prop.y - 30, text: 'candle' });
    this.fireTwists((t) => 'candlesLit' in t && t.candlesLit === this.candlesLitTotal, false);
  }

  private ringBell(prop: StoryProp): void {
    const engine = this.engine;
    const bells = this.props.filter((p) => p.kind === 'bell');
    if (prop.order === this.nextBell) {
      prop.lit = true;
      this.nextBell += 1;
      engine.emitFloatingText(prop.x, prop.y - 50, `♪ ${prop.order}`, '#FDE68A', 1.3);
      engine.emitEvent({ type: 'story_twist', x: prop.x, y: prop.y - 30, text: 'bell' });
      if (this.nextBell > bells.length) this.say('Vaya campanario más afinado. Ni las de la Puerta del Sol en Nochevieja.');
    } else {
      this.wrongBells += 1;
      for (const b of bells) b.lit = false;
      this.nextBell = 1;
      engine.emitFloatingText(prop.x, prop.y - 50, '¡Desafinado! Vuelta a empezar', DANGER, 1.2);
      this.say('¡JA! Más desafinado que un karaoke a las cinco de la mañana. Desde el principio, Mozart.');
    }
  }

  private pullLever(prop: StoryProp): void {
    prop.lit = true;
    this.leversPulled += 1;
    this.engine.emitFloatingText(prop.x, prop.y - 44, '¡Clac!', '#FDE68A', 1.2);
    this.engine.emitEvent({ type: 'story_twist', x: prop.x, y: prop.y - 20, text: 'lever' });
    // Lever twists change the world right away (the bridge appears as you pull it); blasts
    // and damage still wait for the end of the round
    const twists: readonly StoryTwistDef[] = this.level.twists ?? [];
    twists.forEach((twist, idx) => {
      const t = twist.trigger;
      if (this.firedTwists.has(idx) || !('leverPulled' in t) || t.leverPulled !== prop.id) return;
      this.firedTwists.add(idx);
      for (const a of twist.actions) this.runAction(a, false);
    });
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
      if (twist.onlyIfAlive && !this.props.some((p) => p.kind === twist.onlyIfAlive && p.alive)) return;
      this.firedTwists.add(idx);
      for (const action of twist.actions) {
        if (immediate || action.kind === 'say' || action.kind === 'banner') this.runAction(action, false);
        else this.queuedActions.push(action);
      }
    });
  }

  /**
   * `atRoundEnd` runs blasts and damage now; otherwise they wait for the end of the round so the
   * player always gets one turn to react to what Gloomworm announced.
   */
  private runAction(action: StoryTwistAction, atRoundEnd: boolean): void {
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
        this.windCycle = null;
        this.windValue = action.value;
        engine.wind = action.value;
        break;
      case 'wild_wind':
        this.windMode = 'wild';
        this.windCycle = null;
        break;
      case 'wind_cycle':
        this.windMode = 'cycle';
        this.windCycle = { values: action.values, lieAtRound: action.lieAtRound };
        this.applyWindCycle(this.round);
        engine.wind = this.windValue;
        break;
      case 'water_rise':
        this.waterRise = { perRound: action.perRound, maxLevel: action.maxLevel };
        this.raiseWater();
        break;
      case 'gas_rise':
        this.gas = { perRound: action.perRound, maxLevel: action.maxLevel, damage: action.damage };
        if (!Number.isFinite(this.gasTarget)) {
          this.gasTarget = action.startLevel ?? INITIAL_WATER_LEVEL - 10;
          this.gasLevel = Math.min(this.gasLevel, INITIAL_WATER_LEVEL + 40);
        }
        this.raiseGas();
        break;
      case 'tide':
        this.tide = { amplitude: action.amplitude, high: Boolean(action.startHigh) };
        this.applyTide();
        break;
      case 'mines_near_player':
        this.dropMines(action.count);
        break;
      case 'boss_relocate': {
        const boss = this.bossWormId ? engine.wormById.get(this.bossWormId) : undefined;
        if (boss && boss.alive) this.relocateWorm(boss, action.x);
        break;
      }
      case 'boss_hop':
        this.hopSpots = action.spots;
        this.hopIndex = 0;
        this.updateHopMark();
        break;
      case 'boss_swap':
        this.bossSwap = true;
        break;
      case 'activate_props':
        for (const prop of this.props) {
          if (!action.ids.includes(prop.id) || !prop.hidden) continue;
          prop.hidden = false;
          prop.y = groundSurfaceY(engine.terrain, prop.x);
          engine.emitEvent({ type: 'story_twist', x: prop.x, y: prop.y - 20, text: 'sprout' });
        }
        break;
      case 'eruptions':
        this.eruption = { count: action.count, radius: action.radius, damage: action.damage, style: action.style, nearPlayer: action.nearPlayer };
        this.markEruptions();
        break;
      case 'stop_eruptions':
        this.eruption = null;
        this.clearMarks(false);
        break;
      case 'collapse':
        if (!atRoundEnd) {
          this.roundEndActions.push(action);
        } else {
          for (const p of action.points) this.blast(p.x, p.y, p.r, action.damage ?? 10);
          engine.camera.triggerShake(9, 0.5);
        }
        break;
      case 'damage_all':
        if (!atRoundEnd) this.roundEndActions.push(action);
        else this.damageAll(action.amount, action.text);
        break;
      case 'bridge':
        this.buildBridge(action.x0, action.y0, action.x1, action.y1);
        break;
      case 'confiscate': {
        const team = this.playerTeam();
        if (team) {
          for (const w of action.weapons) team.ammo[w] = 0;
          this.ensureWeapon(team);
        }
        break;
      }
      case 'give_enemy': {
        const team = this.enemyTeam();
        if (team) team.ammo[action.weapon] = action.count;
        break;
      }
      case 'unlight': {
        let left = action.count;
        for (const p of [...this.props].reverse()) {
          if (left <= 0) break;
          if (p.kind === 'candle' && p.lit && p.alive) {
            p.lit = false;
            left -= 1;
            engine.emitFloatingText(p.x, p.y - 46, '¡Fuuu! Apagada', '#94A3B8', 1.1);
          }
        }
        this.candlesAllLitRound = 0;
        break;
      }
      case 'wake':
        this.wakeGroup(action.group);
        break;
      case 'darkness':
        this.darkness = action.radius;
        break;
      case 'steal_weapons':
        this.stealEvery = action.every;
        break;
      case 'gravity':
        this.wormGravity = action.scale === 1 ? undefined : action.scale;
        break;
      case 'turn_time':
        this.turnTimeCap = action.seconds > 0 ? action.seconds : undefined;
        break;
      case 'set_hp_all':
        for (const w of engine.worms) {
          if (!w.alive || w.hp <= 0 || this.isBenched(w.id)) continue;
          w.hp = Math.max(1, Math.min(w.maxHp, action.hp));
          w.displayHp = w.hp;
          engine.emitFloatingText(w.x, w.y - 40, `${w.hp} PV`, '#FDE68A', 1.1);
        }
        break;
      case 'move_prop': {
        const prop = this.props.find((p) => p.id === action.id);
        if (prop) {
          prop.x = action.x;
          prop.y = storySurfaceY(engine.terrain, action.x, action.fromY);
          prop.lit = false;
          engine.emitEvent({ type: 'story_twist', x: prop.x, y: prop.y - 20, text: 'move' });
        }
        break;
      }
      case 'gift_crate': {
        const targets = this.freePlayerWorms();
        if (targets.length === 0) break;
        const t = targets[engine.rng.int(0, targets.length - 1)];
        const x = Math.max(80, Math.min(WORLD_WIDTH - 80, t.x + (engine.rng.chance(0.5) ? 1 : -1) * engine.rng.range(40, 80)));
        const crate = this.placeCrate(x, action.crate, action.weaponId, true);
        crate.parachute = true;
        crate.y = engine.terrain.findOpenDropY(x, engine.waterLevel - 40) ?? 80;
        crate.vy = 150;
        engine.emitEvent({ type: 'crate_drop', x, y: crate.y });
        break;
      }
      case 'erode':
        this.erosion = this.erosion ?? { left: 150, right: WORLD_WIDTH - 150, perRound: action.perRound };
        this.erosion.perRound = action.perRound;
        break;
      case 'glitch':
        this.glitchEvery = action.every;
        break;
      case 'roulette':
        // The arsenal spins at the start of each of your rounds (see startRound)
        this.rouletteCount = action.count;
        break;
      case 'swap_mirror':
        this.swapMirror();
        break;
      case 'defect':
        this.defect(action.count);
        break;
    }
    this.hudVersion++;
  }

  // ==================== MEMORY, CONSEQUENCES AND FOSSILS ====================

  /** Earlier forks coming back: tougher or softer foes, a head start, a gift. */
  private applyConsequences(): void {
    const list = this.cfg.consequences ?? [];
    if (list.length === 0) return;
    const engine = this.engine;
    const enemyMul = list.reduce((m, c) => m * (c.enemyHpMul ?? 1), 1);
    if (enemyMul !== 1) {
      for (const id of this.enemyTeam()?.wormIds ?? []) {
        const w = engine.wormById.get(id);
        if (!w) continue;
        const hp = Math.max(10, Math.round(w.maxHp * enemyMul));
        w.maxHp = hp;
        w.hp = hp;
        w.displayHp = hp;
      }
    }
    const team = this.playerTeam();
    const heal = list.reduce((h, c) => h + (c.playerHeal ?? 0), 0);
    for (const id of this.rosterWormIds) {
      const w = engine.wormById.get(id);
      if (!w || heal <= 0) continue;
      w.hp = Math.min(w.maxHp, w.hp + Math.round(w.maxHp * heal));
      w.displayHp = w.hp;
    }
    for (const c of list) {
      for (const [k, v] of Object.entries(c.bonusAmmo ?? {})) {
        if (team && v) team.ammo[k as WeaponId] = (team.ammo[k as WeaponId] ?? 0) + v;
      }
      if (c.medkit && team) {
        const first = engine.wormById.get(team.wormIds[0]);
        if (first) this.placeCrate(Math.max(40, Math.min(WORLD_WIDTH - 40, first.x + 60)), 'medkit', undefined, false);
      }
    }
  }

  private sayRemembered(): void {
    if (this.cfg.memoryLine) this.say(this.cfg.memoryLine);
    for (const c of this.cfg.consequences ?? []) this.say(c.text);
    if (this.fossil) this.say('Por cierto: aquí enterré algo mío. Como lo desentierres, te enteras.');
  }

  /**
   * Buries the level's fossil under solid ground near the middle of the map, searching outwards
   * for a column that is high and thick enough (deterministic: terrain only).
   */
  private placeFossil(): void {
    const def = fossilForLevel(this.level.id);
    if (!def) return;
    const terrain = this.engine.terrain;
    const mid = Math.round(WORLD_WIDTH / 2);
    for (let i = 0; i <= 44; i++) {
      const x = mid + (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 40;
      if (x < 120 || x > WORLD_WIDTH - 120) continue;
      const surface = groundSurfaceY(terrain, x);
      if (surface > this.engine.waterLevel - 90) continue;
      const y = surface + FOSSIL_DEPTH;
      if (!terrain.isSolid(x, y) || !terrain.isSolid(x, y + 24) || !terrain.isSolid(x - 12, y) || !terrain.isSolid(x + 12, y)) continue;
      // Bedrock never breaks: the fossil and the ground above it must be diggable
      if (this.rockBetween(x, surface, y)) continue;
      this.fossil = { id: def.id, sprite: def.sprite, title: def.title, x, y, found: false };
      return;
    }
  }

  private rockBetween(x: number, fromY: number, toY: number): boolean {
    const t = this.engine.terrain;
    for (let y = Math.max(0, Math.round(fromY)); y <= Math.round(toY) + 6; y += 2) {
      const row = y * t.width;
      if (t.data[row + x] === TERRAIN_ROCK || t.data[row + x - 8] === TERRAIN_ROCK || t.data[row + x + 8] === TERRAIN_ROCK) return true;
    }
    return false;
  }

  private checkFossil(): void {
    const f = this.fossil!;
    if (this.engine.terrain.isSolid(f.x, f.y)) return;
    f.found = true;
    this.fossilsFound.push(f.id);
    this.engine.emitFloatingText(f.x, f.y - 18, `¡Fósil! «${f.title}»`, '#FDE68A', 1.25);
    this.engine.emitEvent({ type: 'crate_pickup', x: f.x, y: f.y });
    this.say('¡EH! ¡Eso es mío! Deja mis cosas en paz, cotilla… Bueno, léelo si quieres. Pero no se lo cuentes a nadie.');
    this.hudVersion++;
  }

  private say(text: string): void {
    this.engine.emitEvent({ type: 'story_line', text });
    this.engine.pushLog(`Gloomworm: «${text}»`);
  }

  private raiseWater(): void {
    if (!this.waterRise) return;
    this.baseWater = Math.max(this.waterRise.maxLevel, this.baseWater - this.waterRise.perRound);
    this.applyTide();
  }

  private applyTide(): void {
    const high = this.tide?.high ? this.tide.amplitude : 0;
    this.targetWater = Math.max(120, this.baseWater - high);
  }

  private applyWindCycle(round: number): void {
    if (!this.windCycle) return;
    const values = this.windCycle.values;
    const announced = values[(round - 1) % values.length];
    if (round === this.windCycle.lieAtRound) {
      this.windValue = -announced;
      this.say('¿Eso decía el parte de la AEMET? Ups… hoy sopla justo al revés, pringao.');
    } else {
      this.windValue = announced;
    }
  }

  private nextAnnouncedWind(): number | null {
    if (!this.windCycle) return null;
    const values = this.windCycle.values;
    return values[this.round % values.length];
  }

  private dropMines(count: number): void {
    const engine = this.engine;
    const targets = this.freePlayerWorms();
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

  /**
   * Where a worm sent to x lands: the listed floor, else the ground; when that ground is under
   * water (a floating slab over the sea), the highest dry surface at x instead of the sea bed.
   */
  private landingY(x: number, fromY?: number): number {
    const terrain = this.engine.terrain;
    const y = storySurfaceY(terrain, x, fromY);
    const dryLine = Math.min(this.engine.waterLevel, this.targetWater) - WORM_HALF_H;
    if (y < dryLine) return y;
    const top = terrain.findSurfaceY(Math.round(x));
    return top !== null && top < dryLine ? top : y;
  }

  private relocateWorm(worm: WormEntity, x: number, fromY?: number): void {
    const engine = this.engine;
    const fromX = worm.x;
    const fromWy = worm.y;
    const y = this.landingY(x, fromY) - WORM_HALF_H - 1;
    worm.x = x;
    worm.y = y;
    worm.prevX = x;
    worm.prevY = y;
    worm.vx = 0;
    worm.vy = 0;
    worm.grounded = true;
    worm.tumbling = false;
    worm.rope.active = false;
    if (fromX > 0) engine.emitEvent({ type: 'teleport', x: fromX, y: fromWy, endX: x, endY: y, wormId: worm.id });
    else engine.emitEvent({ type: 'splash', x, y: y + 10, intensity: 1 });
    engine.camera.follow(x, y, true);
  }

  private wakeGroup(group: string): void {
    const engine = this.engine;
    let woke = 0;
    for (const [id, g] of [...this.dormant]) {
      if (g !== group) continue;
      const worm = engine.wormById.get(id);
      this.dormant.delete(id);
      if (!worm || !worm.alive) continue;
      const home = this.homeX.get(id);
      this.relocateWorm(worm, home?.x ?? 1200, home?.fromY);
      engine.emitFloatingText(worm.x, worm.y - 44, '¡Refuerzo!', DANGER, 1.2);
      woke += 1;
    }
    if (woke > 0) {
      this.aiWormsCache = null;
      engine.cachedTurnQueueKey = '';
      engine.bannerText = woke === 1 ? '¡LLEGA UN REFUERZO!' : `¡LLEGAN ${woke} REFUERZOS!`;
      engine.bannerColor = DANGER;
      engine.emitEvent({ type: 'story_twist', text: 'wake' });
    }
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

  private hopBoss(): void {
    const boss = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
    if (!boss || !boss.alive || this.hopSpots.length === 0) return;
    const x = this.hopSpots[this.hopIndex % this.hopSpots.length];
    this.hopIndex += 1;
    this.relocateWorm(boss, x);
    this.engine.emitEvent({ type: 'splash', x, y: boss.y + 10, intensity: 1.3 });
    this.updateHopMark();
  }

  private updateHopMark(): void {
    for (let i = this.marks.length - 1; i >= 0; i--) if (this.marks[i].style === 'hop') this.marks.splice(i, 1);
    if (this.hopSpots.length === 0) return;
    const x = this.hopSpots[this.hopIndex % this.hopSpots.length];
    this.marks.push({ x, y: this.landingY(x), r: 40, style: 'hop' });
  }

  private swapBoss(): void {
    const engine = this.engine;
    const boss = this.bossWormId ? engine.wormById.get(this.bossWormId) : undefined;
    const targets = this.freePlayerWorms();
    if (!boss || !boss.alive || targets.length === 0) return;
    const other = targets[engine.rng.int(0, targets.length - 1)];
    const bx = boss.x;
    const by = boss.y;
    const ox = other.x;
    const oy = other.y;
    // Each lands on the other's floor (tower storeys, floating slabs), not the ground under it
    this.relocateWorm(boss, ox, oy - WORM_HALF_H - 4);
    this.relocateWorm(other, bx, by - WORM_HALF_H - 4);
    engine.emitFloatingText(other.x, other.y - 50, '¡Intercambio!', '#C084FC', 1.2);
    this.say(`${boss.name} y ${other.name} hacen el cambiazo. ¡No le metas fuego amigo al tuyo, tolai!`);
  }

  private swapMirror(): void {
    const engine = this.engine;
    const mine = this.freePlayerWorms();
    const copies = engine.worms.filter((w) => !this.isPlayerWorm(w) && w.alive && w.hp > 0 && !this.isBenched(w.id));
    const n = Math.min(mine.length, copies.length);
    for (let i = 0; i < n; i++) {
      const a = mine[i];
      const b = copies[i];
      const ax = a.x;
      const ay = a.y;
      this.relocateWorm(a, b.x, b.y - WORM_HALF_H - 4);
      this.relocateWorm(b, ax, ay - WORM_HALF_H - 4);
    }
  }

  private defect(count: number): void {
    const engine = this.engine;
    const player = this.playerTeam();
    const enemy = this.enemyTeam();
    if (!player || !enemy) return;
    let left = count;
    for (const id of [...enemy.wormIds]) {
      if (left <= 0) break;
      const w = engine.wormById.get(id);
      if (!w || !w.alive || w.hp <= 0 || this.isBenched(id) || id === this.bossWormId || id === engine.activeWormId) continue;
      enemy.wormIds = enemy.wormIds.filter((x) => x !== id);
      enemy.nextWormIndex = enemy.wormIds.length > 0 ? enemy.nextWormIndex % enemy.wormIds.length : 0;
      player.wormIds.push(id);
      w.teamId = player.id;
      w.lastDamagedByTeamId = undefined;
      engine.emitFloatingText(w.x, w.y - 50, '¡Se pasa a tu bando!', '#4ADE80', 1.3);
      engine.spawnSpeechBubble(w, '¡Paso de currar en B pa Gloomworm! ¡Me cambio de bando!', 2.8, '#4ADE80');
      left -= 1;
    }
    this.aiWormsCache = null;
    engine.cachedTurnQueueKey = '';
  }

  private stealWeapon(): void {
    const engine = this.engine;
    const team = this.playerTeam();
    if (!team) return;
    let best: WeaponId | null = null;
    let bestUses = -1;
    for (const w of WEAPONS) {
      if ((team.ammo[w.id] ?? 0) <= 0 || w.baseDamage <= 0) continue;
      const uses = engine.stats.weaponUsesByTeam(team.id, w.id);
      if (uses > bestUses) {
        best = w.id;
        bestUses = uses;
      }
    }
    if (!best) return;
    const amount = team.ammo[best];
    team.ammo[best] = 0;
    this.ensureWeapon(team);
    let x = 0;
    for (let i = 0; i < 20; i++) {
      x = engine.rng.range(250, WORLD_WIDTH - 250);
      if (groundSurfaceY(engine.terrain, x) < engine.waterLevel - 60) break;
    }
    const crate = this.placeCrate(x, 'rare_weapon', best, true);
    crate.parachute = true;
    crate.y = engine.terrain.findOpenDropY(x, engine.waterLevel - 40) ?? 80;
    crate.vy = 150;
    this.stolenCrates.set(crate.id, { weapon: best, ammo: amount });
    const name = getWeaponById(best).name;
    engine.bannerText = `¡GLOOMWORM TE ROBA: ${name.toUpperCase()}!`;
    engine.bannerColor = DANGER;
    this.say(`Me quedo tu ${name} en concepto de fianza. La he escondido en una caja, búscala si tienes huevos.`);
  }

  private buildBridge(x0: number, y0: number, x1: number, y1: number): void {
    const host = this.engine.getWeaponHost();
    const len = Math.hypot(x1 - x0, y1 - y0);
    const angle = Math.atan2(y1 - y0, x1 - x0);
    const steps = Math.max(1, Math.ceil(len / 40));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      host.onTerrainGirderStamped?.(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, angle);
    }
    this.engine.emitEvent({ type: 'girder_place', x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
  }

  private blast(x: number, y: number, r: number, damage: number): void {
    combatSys.triggerExplosion(this.engine, {
      cx: x,
      cy: y,
      blastRadius: r,
      baseDamage: damage,
      weaponKnockback: 1,
      attackType: 'neutral_mine',
      weaponId: 'mine',
      destroysTerrain: true,
    });
  }

  private damageAll(amount: number, text: string): void {
    const engine = this.engine;
    for (const w of engine.worms) {
      if (!w.alive || w.hp <= 0 || this.isBenched(w.id)) continue;
      w.hp = Math.max(0, w.hp - amount);
      w.hurtTimer = 0.5;
      engine.emitFloatingText(w.x, w.y - 34, `-${amount} ${text}`, '#FB923C', 1);
    }
    engine.camera.triggerShake(12, 0.6);
    engine.emitEvent({ type: 'story_twist', text: 'damage' });
  }

  private markEruptions(): void {
    const e = this.eruption;
    if (!e) return;
    const engine = this.engine;
    for (let i = this.marks.length - 1; i >= 0; i--) if (ERUPTION_STYLES.has(this.marks[i].style)) this.marks.splice(i, 1);
    const targets = this.freePlayerWorms();
    for (let i = 0; i < e.count; i++) {
      let x = 0;
      for (let tries = 0; tries < 16; tries++) {
        x = e.nearPlayer && targets.length > 0
          ? targets[(i + tries) % targets.length].x + engine.rng.range(-70, 70)
          : engine.rng.range(220, WORLD_WIDTH - 220);
        x = Math.max(60, Math.min(WORLD_WIDTH - 60, x));
        if (groundSurfaceY(engine.terrain, x) < engine.waterLevel - 30) break;
      }
      this.marks.push({ x, y: groundSurfaceY(engine.terrain, x), r: e.radius, style: e.style });
      if (e.style === 'burrow') break;
    }
    this.hudVersion++;
  }

  private clearMarks(includeHop: boolean): void {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      if (includeHop || this.marks[i].style !== 'hop') this.marks.splice(i, 1);
    }
  }

  private detonateMarks(): void {
    const e = this.eruption;
    const engine = this.engine;
    const marks = this.marks.filter((m) => m.style !== 'hop');
    this.clearMarks(false);
    if (marks.length === 0) return;
    const enemiesBefore = engine.worms.filter((w) => !this.isPlayerWorm(w) && w.alive && w.hp > 0).map((w) => w.id);
    for (const m of marks) {
      // Re-read the ground: earlier blasts may have dug the spot
      const y = groundSurfaceY(engine.terrain, m.x);
      if (m.owner && !this.props.some((p) => p.id === m.owner && p.alive)) continue;
      this.blast(m.x, y - 6, m.r, m.dmg ?? e?.damage ?? 24);
      if (m.style === 'burrow') {
        const boss = this.bossWormId ? engine.wormById.get(this.bossWormId) : undefined;
        if (boss && boss.alive) this.relocateWorm(boss, m.x);
      }
    }
    this.eruptionKos += enemiesBefore.filter((id) => {
      const w = engine.wormById.get(id);
      return !w || w.hp <= 0 || !w.alive;
    }).length;
    engine.camera.triggerShake(8, 0.45);
  }

  private updateBossPhase(): void {
    const boss = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
    const def = this.level.boss;
    if (!boss || !def || !boss.alive) return;
    const ratio = boss.hp / Math.max(1, boss.maxHp);
    if (this.bossPhase === 1 && ratio <= def.phase2At) {
      this.bossPhase = 2;
      const line = BOSS_PHASE_LINES[boss.skinId]?.p2;
      if (line) this.engine.spawnSpeechBubble(boss, line, 3.2, '#84CC16');
      this.fireTwists((t) => 'bossPhase' in t && t.bossPhase === 2, false);
    }
    if (this.bossPhase === 2 && ratio <= def.phase3At) {
      this.bossPhase = 3;
      const line = BOSS_PHASE_LINES[boss.skinId]?.p3;
      if (line) this.engine.spawnSpeechBubble(boss, line, 3.2, '#F43F5E');
      this.fireTwists((t) => 'bossPhase' in t && t.bossPhase === 3, false);
    }
  }

  // ==================== OUTCOME ====================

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
    for (const k of Object.keys(this.level.playerAmmo) as WeaponId[]) total += team.ammo[k] ?? 0;
    return total;
  }

  private reachedAlive(): number {
    return [...this.reachedWorms].filter((id) => {
      const w = this.engine.wormById.get(id);
      return Boolean(w && w.alive && w.hp > 0);
    }).length;
  }

  private objectiveDone(o: StoryObjectiveDef): boolean {
    switch (o.kind) {
      case 'eliminate':
        return this.enemiesAlive() === 0;
      case 'free_captives':
        return this.caged.size === 0 && this.freedRound.size > 0;
      case 'destroy_effigies':
        return !this.props.some((p) => p.kind === 'effigy' && p.alive);
      case 'destroy_kind':
        return !this.props.some((p) => p.kind === o.prop && p.alive);
      case 'defeat_boss': {
        const boss = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
        return !boss || !boss.alive || boss.hp <= 0;
      }
      case 'reach_flag': {
        const need = o.count === 'all' ? this.freePlayerWorms().length : o.count;
        return need > 0 && this.reachedAlive() >= need;
      }
      case 'visit_flags':
        return !this.props.some((p) => p.kind === 'flag' && !p.lit);
      case 'light_candles':
        return !this.props.some((p) => p.kind === 'candle' && p.alive && !p.lit);
      case 'ring_bells':
        return !this.props.some((p) => p.kind === 'bell' && !p.lit);
      case 'collect_crates':
        return this.cratesCollected >= o.count;
      case 'survive':
        return this.lastRoundSeen > o.rounds;
      case 'hold_zone':
        return this.zoneHeld >= o.rounds;
      case 'hype':
        // Nobody left to impress: the audience gives in rather than stalling the show
        return this.hype >= o.amount || (Boolean(this.level.enemies) && this.enemiesAlive() === 0 && this.dormant.size === 0);
      case 'escort':
        return [...this.vipIds].some((id) => {
          const w = this.engine.wormById.get(id);
          return Boolean(w && w.alive && w.hp > 0 && this.reachedWorms.has(id));
        });
    }
  }

  /** Called by the turn machine at the end of every turn: null while the level is still going. */
  evaluate(): 'victory' | 'defeat' | null {
    if (this.outcome) return this.outcome;
    const collect = this.level.objectives.find((o) => o.kind === 'collect_crates');
    const cratesLeft = this.engine.crates.filter((c) => c.alive && this.storyCrateIds.has(c.id)).length;
    if (this.freePlayerWorms().length === 0) {
      this.outcome = 'defeat';
      this.defeatReason = 'Tu equipo ha caído';
    } else if ([...this.vipIds].some((id) => {
      const w = this.engine.wormById.get(id);
      return !w || !w.alive || w.hp <= 0;
    })) {
      this.outcome = 'defeat';
      this.defeatReason = 'Tu protegido ha caído';
    } else if (this.level.defeatIfCaptivesLost && this.captiveIds.length > 0 && this.captivesAlive() === 0) {
      this.outcome = 'defeat';
      this.defeatReason = 'Los prisioneros se han ahogado';
    } else if (this.level.objectives.every((o) => this.objectiveDone(o))) {
      this.outcome = 'victory';
    } else if (collect && collect.kind === 'collect_crates' && this.cratesCollected + cratesLeft < collect.count) {
      this.outcome = 'defeat';
      this.defeatReason = 'La marea se ha llevado las cajas';
    } else if (this.level.defeatOnNoAmmo && this.limitedAmmoLeft() <= 0 && !this.engine.projectiles.some((p) => p.alive)) {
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
      case 'all_reach':
        return this.freePlayerWorms().every((w) => this.reachedWorms.has(w.id));
      case 'collect_all':
        // Trap crates never count, so "all" means every real crate of the level
        return this.cratesCollected >= (this.level.crates ?? []).filter((c) => c.kind !== 'trap').length;
      case 'eruption_kos':
        return this.eruptionKos >= star.count;
      case 'props_before_round':
        return this.propsClearedRound > 0 && this.propsClearedRound <= star.round;
      case 'candles_by_round':
        return this.candlesAllLitRound > 0 && this.candlesAllLitRound <= star.round;
      case 'no_wrong_bell':
        return this.wrongBells === 0;
      case 'no_friendly_fire':
        return !this.friendlyFire;
      case 'pull_levers':
        return this.leversPulled >= star.count;
      case 'recover_weapons':
        return this.recovered >= star.count;
      case 'combo':
        return this.engine.combosTriggered > 0;
      case 'bomb_kos':
        return this.bombKos >= star.count;
      case 'vip_hp':
        return [...this.vipIds].every((id) => (this.engine.wormById.get(id)?.hp ?? 0) >= star.hp);
      case 'no_gas_damage':
        return !this.gasHurt;
      case 'hype':
        return this.hype >= star.amount;
    }
  }

  buildResult(): StoryLevelResult {
    const outcome = this.evaluate() ?? 'defeat';
    const won = outcome === 'victory';
    const team = this.playerTeam();
    const ownCount = this.cfg.rosterCount + (this.level.captives?.length ?? 0);
    return {
      levelId: this.level.id,
      outcome,
      defeatReason: won ? undefined : this.defeatReason ?? 'Has abandonado',
      stars: [won, this.starMet(this.level.stars[0], won), !this.cfg.relaxed && this.starMet(this.level.stars[1], won)],
      rounds: this.round,
      shots: this.shots,
      fossilsFound: [...this.fossilsFound],
      // Defectors fight with you for this level only
      playerWorms: (team?.wormIds ?? []).slice(0, ownCount).map((id, idx) => {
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

  private objectiveHud(o: StoryObjectiveDef): StoryObjectiveHud {
    const done = this.objectiveDone(o);
    switch (o.kind) {
      case 'eliminate': {
        const total = (this.level.enemies?.members.length ?? 0);
        const left = this.enemiesAlive();
        return { label: 'Vence a los rivales', done, progress: `${Math.max(0, total - left)}/${total}` };
      }
      case 'free_captives':
        return { label: 'Libera a los prisioneros', done, progress: `${this.freedRound.size}/${this.captiveIds.length}` };
      case 'destroy_effigies': {
        const total = this.props.filter((p) => p.kind === 'effigy').length;
        return { label: 'Rompe las efigies', done, progress: `${this.effigiesBroken}/${total}` };
      }
      case 'destroy_kind': {
        const all = this.props.filter((p) => p.kind === o.prop);
        return { label: o.label, done, progress: `${all.filter((p) => !p.alive).length}/${all.length}` };
      }
      case 'defeat_boss':
        return { label: `Derrota al ${this.level.boss?.name ?? 'Guardián'}`, done };
      case 'reach_flag': {
        const need = o.count === 'all' ? this.freePlayerWorms().length : o.count;
        return { label: o.count === 'all' ? 'Llevad a todos a la meta' : 'Llega a la meta', done, progress: `${this.reachedAlive()}/${need}` };
      }
      case 'visit_flags': {
        const all = this.props.filter((p) => p.kind === 'flag');
        const ordered = all.some((p) => p.order !== undefined);
        const label = ordered && !done ? `Carrera: ve al punto ${this.nextFlagOrder}` : 'Visita todos los puntos';
        return { label, done, progress: `${all.filter((p) => p.lit).length}/${all.length}` };
      }
      case 'light_candles': {
        const all = this.props.filter((p) => p.kind === 'candle' && p.alive);
        return { label: 'Enciende las velas (Fuego)', done, progress: `${all.filter((p) => p.lit).length}/${all.length}` };
      }
      case 'ring_bells': {
        const all = this.props.filter((p) => p.kind === 'bell');
        return { label: `Campanas en orden · toca la ${Math.min(this.nextBell, all.length)}`, done, progress: `${this.nextBell - 1}/${all.length}` };
      }
      case 'collect_crates':
        return { label: 'Recoge cajas', done, progress: `${this.cratesCollected}/${o.count}` };
      case 'survive':
        return { label: `Aguanta ${o.rounds} rondas`, done, progress: `${Math.min(this.lastRoundSeen, o.rounds)}/${o.rounds}` };
      case 'hold_zone':
        return { label: 'Controla la zona al final de la ronda', done, progress: `${this.zoneHeld}/${o.rounds}` };
      case 'escort':
        return { label: 'Lleva a tu protegido a la salida', done };
      case 'hype':
        return { label: 'Llena el aplausómetro', done, progress: `${Math.min(this.hype, o.amount)}/${o.amount}` };
    }
  }

  getHud(): StoryHud {
    // The HUD snapshot asks for this ~10 times a second; rebuild only when something it shows
    // may have changed, so the React overlay keeps the same object and skips re-rendering.
    let hpSum = 0;
    let alive = 0;
    for (const w of this.engine.worms) {
      if (!w.alive) continue;
      alive++;
      hpSum += Math.ceil(w.hp);
    }
    let propSig = 0;
    for (const p of this.props) propSig = (propSig * 31 + (p.alive ? 1 : 0) + (p.lit ? 2 : 0) + (p.hidden ? 4 : 0) + ((p.timer ?? 0) + 1) * 8) | 0;
    const ammo = this.level.playerAmmo && this.level.defeatOnNoAmmo ? this.limitedAmmoLeft() : 0;
    const key = [
      this.hudVersion, this.round, this.lastRoundSeen, alive, hpSum, Math.round(this.targetWater), Math.round(this.baseWater),
      this.hype, propSig, this.marks.length, this.armorHp, ammo, this.bossPhase, this.windMode, this.windValue,
      this.freedRound.size, this.effigiesBroken, this.cratesCollected, this.zoneHeld, this.nextBell, this.nextFlagOrder,
      this.reachedWorms.size, this.stolenCrates.size, this.dormant.size, this.caged.size, this.darkness,
      this.rouletteWeapons.join(','), this.tide?.high ?? '', this.hopSpots.length, this.turnTimeCap, this.wormGravity ?? '',
      this.erosion ? 1 : 0, this.gas ? 1 : 0, this.glitchEvery, this.vipIds.size, this.bossShieldActive() ? 1 : 0,
    ].join('|');
    if (this.hudCache && this.hudCache.key === key) return this.hudCache.hud;
    const hud = this.buildHud();
    this.hudCache = { key, hud };
    return hud;
  }

  private buildHud(): StoryHud {
    const objectives = this.level.objectives.map((o) => this.objectiveHud(o));
    const alerts: string[] = [];
    if (this.level.playerAmmo && this.level.defeatOnNoAmmo) {
      const left = this.limitedAmmoLeft();
      alerts.push(`Disparos: ${left === Infinity ? '∞' : left}`);
    }
    if (this.level.roundLimit) alerts.push(`Ronda ${Math.min(this.round, this.level.roundLimit)} de ${this.level.roundLimit}`);
    if (this.waterRise && this.baseWater > this.waterRise.maxLevel) {
      const biome = getBiomeById(this.level.biome);
      const subject = biome.fluidDestination.startsWith('a la ')
        ? `La ${biome.fluidName}`
        : `El ${biome.fluidName}`;
      alerts.push(`${subject} sube cada ronda`);
    }
    if (this.tide) alerts.push(this.tide.high ? 'Marea alta · baja la próxima ronda' : 'Marea baja · sube la próxima ronda');
    if (this.windMode === 'fixed' && this.windValue !== 0) alerts.push('Viento fijado por Gloomworm');
    if (this.windMode === 'wild') alerts.push('Viento loco');
    const next = this.nextAnnouncedWind();
    if (next !== null) alerts.push(`Próxima ronda: viento ${next > 0 ? '→' : '←'} ${Math.abs(next)}`);
    if (this.levelUsesHype() && !this.level.objectives.some((o) => o.kind === 'hype')) {
      const gate = this.level.boss?.hypeGate;
      alerts.push(gate && this.hype < gate ? `Aplausómetro: ${this.hype}/${gate} para poder dañar al jefe` : `Aplausómetro: ${this.hype}`);
    }
    if (this.turnTimeCap) alerts.push(`Turnos exprés: ${this.turnTimeCap} s`);
    if (this.wormGravity !== undefined) alerts.push(`Ingravidez: los gusanos pesan un ${Math.round(this.wormGravity * 100)} %`);
    if (this.erosion) alerts.push('El tablero se deshace por los bordes cada ronda');
    if (this.glitchEvery > 0) {
      const next = this.glitchEvery - (this.round % this.glitchEvery);
      alerts.push(next === this.glitchEvery ? `Glitch al empezar la ronda ${this.round + this.glitchEvery}` : `Glitch en ${next} ronda${next === 1 ? '' : 's'}`);
    }
    if (this.rouletteCount > 0 && this.rouletteWeapons.length > 0) {
      alerts.push(`Ruleta: ${this.rouletteWeapons.map((w) => getWeaponById(w).name).join(', ')}`);
    }
    if (this.marks.some((m) => m.style === 'turret')) alerts.push('Torretas: disparan a su marca al final de la ronda');
    if (this.props.some((p) => p.kind === 'spring' && p.alive)) alerts.push('Manantial: cura a quien esté dentro al final de la ronda');
    const erupting = this.marks.filter((m) => ERUPTION_STYLES.has(m.style));
    if (erupting.length > 0) {
      const style = erupting[0].style;
      alerts.push(
        style === 'lava'
          ? 'Grietas marcadas: estallan al final de la ronda'
          : style === 'rock'
            ? 'Caen rocas en las sombras al final de la ronda'
            : '¡Temblor! El jefe saldrá en la marca',
      );
    }
    if (this.hopSpots.length > 0) alerts.push('El jefe saltará a la isla marcada');
    const sprouts = this.props.filter((p) => p.kind === 'sprout' && p.alive && !p.hidden).length;
    if (sprouts > 0) alerts.push(`Brotes activos: ${sprouts} (curan al jefe)`);
    if (this.stolenCrates.size > 0) alerts.push(`Armas robadas escondidas: ${this.stolenCrates.size}`);
    if (this.dormant.size > 0) alerts.push('Se esperan refuerzos');
    if (this.gas) alerts.push(`Gas tóxico: -${this.gas.damage} al final de la ronda a quien esté debajo`);
    const ticking = this.props.filter((p) => p.kind === 'bomb' && p.alive && p.timer !== undefined);
    if (ticking.length > 0) {
      const soonest = Math.min(...ticking.map((p) => (p.lit ? 0 : p.timer ?? 99)));
      alerts.push(soonest <= 0 ? '¡Una bomba estalla al final de la ronda!' : `Bombas: la primera estalla en ${soonest} ronda${soonest === 1 ? '' : 's'}`);
    }
    if (this.props.some((p) => p.kind === 'portal')) alerts.push('Los portales llevan a su pareja del mismo color');
    if (this.vipIds.size > 0) alerts.push('Si cae tu protegido, pierdes');
    if (this.darkness > 0) alerts.push('Oscuridad: solo ves cerca de los tuyos');
    if (this.caged.size > 0 && (this.waterRise || this.tide)) {
      const lowest = Math.max(...[...this.caged.keys()].map((id) => this.engine.wormById.get(id)?.y ?? 0));
      if (this.targetWater - lowest < 60) alerts.push('¡Una jaula está a punto de inundarse!');
    }
    for (const t of this.level.twists ?? []) {
      // Countdown of a conditional catastrophe (the forge) while its props still stand
      if (
        t.onlyIfAlive &&
        'round' in t.trigger &&
        t.trigger.round >= this.round &&
        !this.firedTwists.has((this.level.twists ?? []).indexOf(t)) &&
        this.props.some((p) => p.kind === t.onlyIfAlive && p.alive)
      ) {
        alerts.push(`¡Estallido en la ronda ${t.trigger.round}!`);
        break;
      }
    }

    let boss: StoryHud['boss'];
    const bossWorm = this.bossWormId ? this.engine.wormById.get(this.bossWormId) : undefined;
    if (bossWorm && this.level.boss) {
      const armor = this.level.boss.armor;
      boss = {
        name: this.level.boss.name,
        hp: Math.max(0, Math.ceil(bossWorm.hp)),
        maxHp: bossWorm.maxHp,
        phase: this.bossPhase,
        shield: this.bossShieldActive() || this.armorHp > 0 || Boolean(this.level.boss.hypeGate && this.hype < this.level.boss.hypeGate),
        shieldLabel: this.level.boss.shieldLabel,
        armor: armor ? { hp: this.armorHp, max: armor.hp } : undefined,
      };
    }

    return { levelCode: this.level.code, title: this.level.title, objectives, alerts, boss, version: this.hudVersion };
  }

  /** Name for a captive overhead label ("Prisionero"). */
  captiveLabel(wormId: string): string | null {
    if (!this.caged.has(wormId)) return null;
    const w = this.engine.wormById.get(wormId);
    return w ? `${getSkinById(w.skinId).name} · enjaulado` : null;
  }
}
