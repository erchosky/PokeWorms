import { getBiomeById } from '../data/biomes';
import { getHeldItemById } from '../data/heldItems';
import { getSkinById } from '../data/pokemonSkins';
import { getSchemeById } from '../data/schemes';
import { TYPE_META } from '../data/typeChart';
import {
  CRATE_REWARD_WEAPONS,
  createInitialAmmo,
  getWeaponById,
  WeaponId,
} from '../data/weapons';
import { BIOME_WEATHER_POOL, getWeatherById, WeatherId } from '../data/weather';
import {
  AIM_PANIC_QUIPS,
  COMBO_QUIPS,
  EVOLUTION_QUIPS,
  FIRE_REACTION_QUIPS,
  FLYING_PANIC_QUIPS,
  formatTemplate,
  FRIENDLY_FIRE_QUIPS,
  GRUDGE_TRIGGER_QUIPS,
  HURT_QUIPS,
  LAST_WORDS_QUIPS,
  MISS_RETORT_REPLIES,
  MISSED_SHOT_QUIPS,
  pickBanterConversation,
  pickRivalryQuip,
  SPECIES_TURN_QUIPS,
  TEAMMATE_KO_QUIPS,
  TICKER_DROWN_TEMPLATES,
  TICKER_FRIENDLY_TEMPLATES,
  TICKER_KO_TEMPLATES,
  TICKER_SUPER_EFFECTIVE_TEMPLATES,
} from '../data/wormDialogues';
import { AIController } from './AIController';
import { Camera } from './Camera';
import { BlastHitResult, CombatResolver } from './CombatResolver';
import { CrateManager } from './CrateManager';
import { MatchStats } from './MatchStats';
import { SkillshotTracker } from './SkillshotTracker';
import { SuddenDeathManager } from './SuddenDeathManager';
import {
  SAVE_APP_VERSION,
  SAVE_SCHEMA_VERSION,
  SavedLocalMatch,
  SavedWormExtras,
} from './MatchPersistence';
import { applyWormWalkStep, computeWormJumpMult, computeWormWalkSpeedMult } from './MovementPhysics';
import { Physics } from './Physics';
import { PRNG } from './PRNG';
import { ReplayRecorder } from './ReplayRecorder';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TerrainGenerator } from './TerrainGenerator';
import {
  decodeMaskRle,
  DirtyRect,
  encodeMaskRle,
  TerrainMask,
} from './TerrainMask';
import { TurnMachine } from './TurnMachine';
import {
  CombatLogEntry,
  CrateEntity,
  CrateKind,
  EngineEvent,
  FallingTerrainChunk,
  FIXED_DT,
  GRAVITY,
  HudSnapshot,
  HyperBeamState,
  INITIAL_WATER_LEVEL,
  InputState,
  LastShotRecord,
  MatchConfig,
  MatchSummary,
  ProjectileEntity,
  SpeechBubbleEntity,
  SuddenDeathVariant,
  TeamState,
  TimeOfDay,
  TurnPhase,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WORM_HALF_H,
  WORM_HALF_W,
  WormEntity,
} from './types';
import {
  PendingLightningStrike,
  WeaponExecutor,
  WeaponHostContext,
} from './WeaponExecutor';
import type {
  CompactTeamDelta,
  CompactWormDelta,
  EngineDeltaSnapshot,
  EngineNetworkSnapshot,
  SerializedWorm,
  TerrainCarveOp,
  WireStateSync,
} from '../net/protocol';

export interface EngineListeners {
  onHudUpdate?: (snapshot: HudSnapshot) => void;
  onEvent?: (event: EngineEvent) => void;
  onTerrainCarved?: (cx: number, cy: number, radius: number, isFire?: boolean) => void;
  onTerrainBeamCarved?: (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    isFire?: boolean,
  ) => void;
  onTerrainRegionDirty?: (rect: DirtyRect, applyScorch?: boolean) => void;
  onTerrainChunkDetached?: (chunk: FallingTerrainChunk) => void;
  onTerrainChunkLanded?: (chunk: FallingTerrainChunk, rewelded: boolean) => void;
  onTerrainChunkWelded?: (op: Extract<TerrainCarveOp, { kind: 'weld' }>) => void;
}

const MAX_PICKUP_CRATES = 4;
const MAX_ACTIVE_MINES = 3;
const STALE_CRATE_ROUNDS = 6;

/** Turn-start banter waits for the TURN_INTRO banner (1.0 s) to clear before the first bubble. */
const TURN_START_DIALOGUE_DELAY = 0.95;

export class GameEngine {
  readonly config: MatchConfig;
  readonly terrain: TerrainMask;
  readonly camera: Camera;
  readonly stats: MatchStats;
  readonly turnMachine: TurnMachine;
  readonly ai: AIController;
  readonly rng: PRNG;
  readonly surfaceZones = new SurfaceZoneManager();
  readonly replayRecorder = new ReplayRecorder();
  readonly skillshots = new SkillshotTracker();
  private readonly aiRng: PRNG;
  /** Cosmetic-only randomness (quips, banter, ticker lines): never perturbs gameplay RNG (crates, crits…). */
  private readonly dialogueRng: PRNG;
  private readonly weaponExecutor: WeaponExecutor;
  girderAngle: number = 0;
  suddenDeathVariant: SuddenDeathVariant = 'water_rise';
  timeOfDay: TimeOfDay = 'day';
  combatLog: CombatLogEntry[] = [];
  private combatLogSeq: number = 1;
  private lastFootstepAt: number = 0;
  private firstBloodEmitted: boolean = false;
  private tickerTimer: number = 3.2;
  private lastFiredWeaponId: WeaponId = 'flamethrower';
  private lastFiredPower: number = 0.6;
  private lastFiredWormId: string = '';

  teams: TeamState[] = [];
  worms: WormEntity[] = [];
  projectiles: ProjectileEntity[] = [];
  crates: CrateEntity[] = [];
  speechBubbles: SpeechBubbleEntity[] = [];
  private pendingSpeechReplies: {
    wormId: string;
    text: string;
    delay: number;
    duration: number;
    color?: string;
  }[] = [];
  private lastQuipBySkin = new Map<string, string>();
  fallingChunks: FallingTerrainChunk[] = [];
  hyperBeam: HyperBeamState | null = null;
  pendingLightnings: PendingLightningStrike[] = [];

  wind: number = 0;
  waterLevel: number = INITIAL_WATER_LEVEL;
  weather: WeatherId = 'clear';
  nextWeather: WeatherId = 'clear';
  weatherTurnsLeft: number = 3;
  combosTriggered: number = 0;
  wormsEvolved: number = 0;
  hitstopTimer: number = 0;
  private lastBiomeEventRound: number = 0;
  private seafoamTideOffset: number = 0;
  private aimPanicCooldown: number = 0;
  private lastDeltaEventLogTickerId: number = 0;
  private cachedTurnQueueKey: string = '';
  private cachedTurnQueueResult: {
    queue: NonNullable<HudSnapshot['turnQueue']>;
    turnsUntilMyTurn: number | null;
  } = { queue: [], turnsUntilMyTurn: null };
  private cachedNearestEnemyKey: string = '';
  private cachedNearestEnemy: { type: HudSnapshot['nearestEnemyType']; name: string | null } = {
    type: null,
    name: null,
  };
  private lastDeltaHadFallingChunks: boolean = false;
  activeTeamIndex: number = 0;
  activeWormId: string = '';
  paused: boolean = false;
  elapsedTime: number = 0;

  // Keyboard reticle for targeted weapons (Trueno / Teletransporte)
  targetCursorX: number = WORLD_WIDTH * 0.5;
  targetCursorY: number = 420;
  usingKeyboardTarget: boolean = false;

  bannerText: string | null = null;
  bannerColor: string = '#FACC15';
  tickerText: string = '¡Empieza el combate en PokéWorms!';
  tickerId: number = 1;
  eventLog: string[] = [];
  matchSummary: MatchSummary | null = null;
  terrainVersion: number = 0;

  private listeners: EngineListeners;
  private accumulator: number = 0;
  private entityIdCounter: number = 1;
  private lastShotWeaponNoRetreat: boolean = false;
  private hudEmitTimer: number = 0;
  private hudDirty: boolean = false;
  private lastHudSig: string = '';
  private cachedAmmoRef: Record<WeaponId, number> | null = null;
  private cachedAmmoKey: string = '';
  private suddenDeathAnnounced: boolean = false;
  private lastSuddenDeathRound: number = 0;
  private activeCrateDropId: string | null = null;
  private lastCrateDropRound: number = 0;
  private pendingCrateSkip: boolean = false;
  private turnActionFired: boolean = false;
  private turnDamageDealt: number = 0;
  private killCamTimer: number = 0;
  private killCamPrevZoom: number = 0.92;
  private killCamSubstepSkip: number = 0;
  private inTickLoop: boolean = false;
  private activeDyingWormId: string | null = null;
  private activeWormCache: WormEntity | undefined = undefined;
  private wormById = new Map<string, WormEntity>();
  private teamById = new Map<string, TeamState>();
  private readonly cachedWeaponHost: WeaponHostContext;
  private remoteControlled: boolean = false;
  private localPlayerId: string | null = null;
  private remoteInterpolateElapsed: number = 0;
  private remoteSnapshotInterval: number = 0.055;
  private lastSnapshotReceivedAt: number = 0;
  private lastDeltaBaseline: EngineNetworkSnapshot | null = null;
  private lastOnlineHudEmitAt: number = 0;
  private pendingOnlineHudFlush: boolean = false;
  private cachedTeamsSummaryKey: string = '';
  private cachedTeamsSummary: HudSnapshot['teams'] = [];
  private readonly prevProjMap = new Map<string, { x: number; y: number }>();
  private readonly prevCrateMap = new Map<string, { x: number; y: number }>();
  private readonly prevBubbleMap = new Map<string, { x: number; y: number }>();
  private remoteGhostProjId: string | null = null;
  private remoteGhostSampleTick: number = 0;
  /** Tutorial only: while true the training dummy can't drop below 1 HP nor be launched away. */
  tutorialEnemyShield: boolean = true;
  private readonly tutorialSpawns = new Map<string, { x: number; y: number }>();

  private input: InputState = {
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

  constructor(config: MatchConfig, listeners: EngineListeners = {}) {
    this.config = config;
    this.listeners = listeners;
    this.rng = new PRNG(config.seed);
    this.aiRng = new PRNG(config.seed ^ 0x7f7f7f7f);
    this.dialogueRng = new PRNG(config.seed ^ 0x2468ace1);
    this.terrain = new TerrainMask(WORLD_WIDTH, WORLD_HEIGHT);
    this.camera = new Camera();
    this.stats = new MatchStats();
    this.ai = new AIController();
    this.weaponExecutor = new WeaponExecutor();

    this.turnMachine = new TurnMachine(
      {
        turnTime: config.turnTime,
        suddenDeathTurn: config.suddenDeathTurn,
        disableSafetySuddenDeath: Boolean(config.tutorial),
      },
      {
        onPhaseEnter: (phase, prev) => this.handlePhaseEnter(phase, prev),
        onCountdownSecond: (sec) => {
          this.emitEvent({ type: 'countdown_tick', value: sec });
        },
        onActionFailsafeTimeout: () => this.forceClearStalledActions(),
        hasActiveProjectilesOrActions: () => this.hasActiveActions(),
        hasPendingKOs: () => this.hasPendingKOs(),
        areAllWormsSettled: () => this.areAllWormsSettled(),
        shouldDropCrate: (_turn, round) =>
          this.config.crateFrequency > 0 &&
          round > this.lastCrateDropRound &&
          round % this.config.crateFrequency === 0,
        isMatchOver: () => this.countSurvivingTeams() <= 1,
        isActiveWormAliveForRetreat: () => {
          const w = this.getActiveWorm();
          return Boolean(w && w.alive && w.hp > 0);
        },
        getActiveWeaponHasNoRetreat: () => this.lastShotWeaponNoRetreat,
      },
    );

    this.cachedWeaponHost = this.createWeaponHost();
    this.initMatch();
  }

  private nextId(prefix: string): string {
    return `${prefix}_${this.entityIdCounter++}`;
  }

  get renderAlpha(): number {
    if (this.remoteControlled) {
      // Allow slight bounded extrapolation (up to 1.35) if a packet is slightly late
      // so moving entities glide smoothly instead of freezing!
      const raw = this.remoteInterpolateElapsed / Math.max(0.016, this.remoteSnapshotInterval);
      return Math.max(0, Math.min(1.35, raw));
    }
    return Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
  }

  setRemoteControlled(remote: boolean, localPlayerId: string | null = null): void {
    this.remoteControlled = remote;
    this.localPlayerId = localPlayerId;
  }

  setLocalPlayerId(localPlayerId: string | null): void {
    this.localPlayerId = localPlayerId;
  }

  isRemoteControlled(): boolean {
    return this.remoteControlled;
  }

  isActiveWormAI(): boolean {
    const team = this.getActiveTeam();
    if (!team) return false;
    if (team.controller !== 'human') return true;
    const worm = this.getActiveWorm();
    return Boolean(worm?.botControlled);
  }

  canPlayerControl(playerId: string | null): boolean {
    const team = this.getActiveTeam();
    const worm = this.getActiveWorm();
    if (!team || !worm || !worm.alive || worm.hp <= 0) return false;
    if (this.isActiveWormAI()) return false;
    if (playerId === null) return true;
    return worm.ownerPlayerId === playerId;
  }

  setPlayerBotOverride(playerId: string, enabled: boolean, disconnected?: boolean): void {
    let changed = false;
    for (const w of this.worms) {
      if (w.ownerPlayerId === playerId) {
        if (w.botControlled !== enabled) {
          w.botControlled = enabled;
          changed = true;
        }
        if (disconnected !== undefined && w.disconnected !== disconnected) {
          w.disconnected = disconnected;
          changed = true;
        }
      }
    }
    if (changed) {
      this.emitHudSnapshot(true);
    }
  }

  spawnPlayerEmote(playerId: string, text: string, color?: string): void {
    const active = this.getActiveWorm();
    const target =
      (active && active.alive && active.ownerPlayerId === playerId ? active : undefined) ??
      this.worms.find((w) => w.alive && w.ownerPlayerId === playerId);
    if (!target) return;
    this.spawnSpeechBubble(target, text.slice(0, 64), 2.4, color);
  }

  forceTeamDefeat(teamId: string): void {
    for (const w of this.worms) {
      if (w.teamId === teamId && w.alive) {
        w.alive = false;
        w.hp = 0;
        w.animState = 'ko';
      }
    }
    this.turnMachine.transitionTo('VICTORY_CHECK');
  }

  // ==================== TUTORIAL ====================

  /** Tutorial: gives the player infinite ammo of exactly these weapons and selects one of them. */
  setTutorialLoadout(weapons: readonly WeaponId[], select: WeaponId): void {
    if (!this.config.tutorial) return;
    const team = this.teams[this.getTutorialHumanTeamIndex()];
    if (!team) return;
    for (const id of Object.keys(team.ammo) as WeaponId[]) team.ammo[id] = 0;
    for (const id of weapons) team.ammo[id] = Infinity;
    team.selectedWeapon = select;
    this.cachedAmmoRef = null;
    this.cachedAmmoKey = '';
    this.emitHudSnapshot(true);
  }

  private getTutorialHumanTeamIndex(): number {
    const idx = this.teams.findIndex((t) => t.controller === 'human');
    return idx >= 0 ? idx : 0;
  }

  private getTutorialHumanTeamId(): string | undefined {
    return this.teams[this.getTutorialHumanTeamIndex()]?.id;
  }

  /** Tutorial: the player's worms can never die; the dummy only once its shield is dropped. */
  private isTutorialProtected(worm: WormEntity): boolean {
    if (!this.config.tutorial) return false;
    if (worm.teamId === this.getTutorialHumanTeamId()) return true;
    return this.tutorialEnemyShield;
  }

  private enforceTutorialHpFloor(): void {
    if (!this.config.tutorial) return;
    for (const w of this.worms) {
      if (w.alive && w.hp < 1 && this.isTutorialProtected(w)) w.hp = 1;
    }
  }

  private getTutorialSpawnPoints(teamSizes: number[]): { x: number; y: number }[] {
    const points: { x: number; y: number }[] = [];
    teamSizes.forEach((size, teamIdx) => {
      const isHuman = this.config.teams[teamIdx]?.controller === 'human';
      const baseX = isHuman ? TerrainGenerator.TUTORIAL_PLAYER_X : TerrainGenerator.TUTORIAL_DUMMY_X;
      for (let i = 0; i < size; i++) {
        const x = baseX + i * 70 * (isHuman ? -1 : 1);
        const surfaceY = this.terrain.findSurfaceY(x) ?? 640;
        points.push({ x, y: surfaceY - WORM_HALF_H - 1 });
      }
    });
    return points;
  }

  /** Tutorial: falling into the water just puts you back on land instead of a KO. */
  private respawnTutorialWorm(worm: WormEntity): boolean {
    const spawn = this.tutorialSpawns.get(worm.id);
    if (!spawn) return false;
    this.emitEvent({ type: 'splash', x: worm.x, y: this.waterLevel, intensity: 1.0 });
    const surfaceY = this.terrain.findSurfaceY(spawn.x);
    const y = (surfaceY ?? spawn.y + WORM_HALF_H) - WORM_HALF_H - 40;
    worm.x = spawn.x;
    worm.prevX = spawn.x;
    worm.y = y;
    worm.prevY = y;
    worm.vx = 0;
    worm.vy = 0;
    worm.grounded = false;
    worm.tumbling = false;
    worm.skidding = false;
    worm.rope.active = false;
    worm.dig.active = false;
    worm.hp = Math.max(1, worm.hp);
    this.emitFloatingText(worm.x, worm.y - 30, '¡De vuelta a tierra firme!', '#38BDF8', 1.0);
    if (worm.id === this.activeWormId) this.camera.follow(worm.x, worm.y, true);
    return true;
  }

  private createWeaponHost(): WeaponHostContext {
    const host: WeaponHostContext = {
      terrain: this.terrain,
      worms: this.worms,
      projectiles: this.projectiles,
      pendingLightnings: this.pendingLightnings,
      waterLevel: this.waterLevel,
      rng: this.rng,
      nextId: (p) => this.nextId(p),
      getHyperBeam: () => this.hyperBeam,
      setHyperBeam: (b) => {
        this.hyperBeam = b;
      },
      setLastShotNoRetreat: (v) => {
        this.lastShotWeaponNoRetreat = v;
      },
      beginAction: () => {
        this.turnActionFired = true;
        this.turnMachine.beginAction();
      },
      emitEvent: (ev) => this.emitEvent(ev),
      emitFloatingText: (x, y, txt, col, sc) =>
        this.emitFloatingText(x, y, txt, col, sc),
      onTerrainCarved: (cx, cy, r, isFire) => {
        this.terrainVersion++;
        this.surfaceZones.pruneUnsupportedZones(this.terrain, this.waterLevel);
        this.listeners.onTerrainCarved?.(cx, cy, r, isFire);
      },
      onTerrainBeamCarved: (x0, y0, x1, y1, r, isFire) => {
        this.terrainVersion++;
        this.surfaceZones.pruneUnsupportedZones(this.terrain, this.waterLevel);
        const pad = Math.ceil(r * 1.35) + 4;
        this.listeners.onTerrainRegionDirty?.(
          {
            minX: Math.min(x0, x1) - pad,
            minY: Math.min(y0, y1) - pad,
            maxX: Math.max(x0, x1) + pad,
            maxY: Math.max(y0, y1) + pad,
          },
          true,
        );
        this.listeners.onTerrainBeamCarved?.(x0, y0, x1, y1, r, isFire);
      },
      onTerrainSupportCheck: (cx, cy, r) => {
        if (!this.remoteControlled) {
          this.spawnDetachedChunksFromBlast(cx, cy, r);
        }
      },
      onTerrainGirderStamped: (cx, cy, angleRad) => {
        const rect = this.terrain.stampGirder(Math.round(cx), Math.round(cy), 46, 8, angleRad);
        this.terrainVersion++;
        this.listeners.onTerrainRegionDirty?.(rect, false);
      },
      onWeaponFired: (weaponId, worm, team, power) => {
        this.lastFiredWeaponId = weaponId;
        this.lastFiredPower = power;
        this.lastFiredWormId = worm.id;
        this.stats.recordWeaponUse(weaponId);
        this.replayRecorder.record({
          type: 'fire',
          wormId: worm.id,
          weaponId,
          aimAngle: worm.aimAngle,
          facing: worm.facing,
          power,
          x: worm.x,
          y: worm.y,
        });
        // Held item Life Orb: +25% damage in CombatResolver, 8 HP recoil on attack (cannot self-KO below 1 HP)
        const atkItem = getHeldItemById(worm.heldItem);
        if (!worm.heldItemUsed && atkItem.recoilDamage && atkItem.recoilDamage > 0 && worm.hp > 1) {
          const recoil = Math.min(worm.hp - 1, atkItem.recoilDamage);
          if (recoil > 0) {
            worm.hp -= recoil;
            this.emitFloatingText(worm.x, worm.y - 42, `-${recoil} Vidasfera`, '#F43F5E', 0.92);
          }
        }
        void team;
      },
      recordTerrainDestroyed: (tid, px) =>
        this.stats.recordTerrainDestroyed(tid, px),
      applyHitToWorm: (h, atk, tid) => this.applyHitToWorm(h, atk, tid),
      triggerExplosion: (p) => this.triggerExplosion(p),
      triggerShake: (i, d) => this.camera.triggerShake(i, d),
      followCamera: (x, y, f) => this.camera.follow(x, y, f),
      pushLog: (m) => this.pushLog(m),
      emitHudSnapshot: () => this.emitHudSnapshot(true),
      getWind: () => this.wind,
      getWeather: () => this.weather,
      surfaceZones: this.surfaceZones,
      onWeatherCast: (targetWeather, caster) => {
        this.applyWeatherChange(targetWeather, 4, `${caster.name} invocó ${getWeatherById(targetWeather).name}!`);
      },
      recordLastShot: (worm, team, weaponId, points, impactX, impactY, aimAngle, facing, power) => {
        const rec = { weaponId, points, impactX, impactY, aimAngle, facing, power };
        worm.lastShot = rec;
        team.lastShot = rec;
      },
    };
    Object.defineProperties(host, {
      worms: { get: () => this.worms, enumerable: true },
      projectiles: { get: () => this.projectiles, enumerable: true },
      pendingLightnings: { get: () => this.pendingLightnings, enumerable: true },
      waterLevel: { get: () => this.waterLevel, enumerable: true },
    });
    return host;
  }

  private getWeaponHost(): WeaponHostContext {
    return this.cachedWeaponHost;
  }

  private initMatch(): void {
    // Separate RNG streams for terrain vs spawns vs match combat for strict determinism
    const isTutorial = Boolean(this.config.tutorial);
    if (isTutorial) {
      TerrainGenerator.generateTutorial(this.terrain);
    } else {
      TerrainGenerator.generate(
        this.terrain,
        this.config.biome,
        this.config.topography,
        this.config.seed ^ 0xa5a5a5a5,
      );
    }

    const spawnRng = new PRNG(this.config.seed ^ 0x3c3c3c3c);
    const teamSizes = this.config.teams.map((t) => t.members.length);
    const totalWorms = teamSizes.reduce((s, n) => s + n, 0);
    const spawnPoints = isTutorial
      ? this.getTutorialSpawnPoints(teamSizes)
      : TerrainGenerator.findSpawnPoints(
          this.terrain,
          totalWorms,
          spawnRng,
          this.waterLevel,
          teamSizes,
        );
    this.tutorialSpawns.clear();

    const scheme = getSchemeById(this.config.scheme);

    this.teams = [];
    this.worms = [];
    this.projectiles = [];
    this.crates = [];
    this.speechBubbles = [];
    this.pendingSpeechReplies = [];
    this.surfaceZones.clear();
    this.hyperBeam = null;
    this.pendingLightnings = [];
    this.eventLog = [];
    this.combatLog = [];
    this.combatLogSeq = 1;
    this.lastFootstepAt = 0;
    this.firstBloodEmitted = false;
    this.suddenDeathVariant = SuddenDeathManager.pickVariant(
      this.config.seed,
      this.config.suddenDeathVariant,
    );
    const todPool: readonly TimeOfDay[] = ['day', 'dawn', 'night'];
    this.timeOfDay =
      this.config.timeOfDay ??
      (this.config.biome === 'lavender_tower'
        ? // Haunted tower stays spooky (night or dawn), but no longer identical every match
          (['night', 'night', 'dawn'] as const)[Math.abs(this.config.seed >> 3) % 3]
        : todPool[Math.abs(this.config.seed >> 3) % todPool.length]);
    this.matchSummary = null;
    this.waterLevel = INITIAL_WATER_LEVEL;
    this.combosTriggered = 0;
    this.wormsEvolved = 0;
    this.hitstopTimer = 0;
    this.lastBiomeEventRound = 0;
    this.aimPanicCooldown = 0;
    const weatherPool = BIOME_WEATHER_POOL[this.config.biome] ?? ['clear'];
    if (this.config.weatherEnabled === false) {
      this.weather = 'clear';
      this.nextWeather = 'clear';
      this.weatherTurnsLeft = 99;
    } else {
      this.weather = this.rng.pick(weatherPool);
      this.nextWeather = this.rng.pick(weatherPool);
      this.weatherTurnsLeft = 3;
    }
    this.suddenDeathAnnounced = false;
    this.lastSuddenDeathRound = 0;
    this.lastCrateDropRound = 0;
    this.pendingCrateSkip = false;
    this.killCamTimer = 0;
    this.killCamSubstepSkip = 0;
    this.activeDyingWormId = null;
    this.activeWormCache = undefined;
    this.wormById.clear();
    this.terrainVersion = 0;
    this.lastHudSig = '';
    this.cachedAmmoRef = null;
    this.cachedAmmoKey = '';
    this.lastDeltaBaseline = null;

    let spawnIdx = 0;
    const normalizeStats = Boolean(this.config.normalizeStats || scheme.normalizeStats);
    for (const tCfg of this.config.teams) {
      const teamWormIds: string[] = [];
      for (const member of tCfg.members) {
        const skin = getSkinById(member.skinId);
        const item = getHeldItemById(member.heldItem);
        const pt = spawnPoints[spawnIdx++];
        const wormId = this.nextId('worm');
        const baseHp = normalizeStats ? 100 : skin.baseHp;
        const itemHpBonus = scheme.startingHpOverride !== undefined ? 0 : (item.maxHpBonus ?? 0);
        const startHp = Math.max(1, (scheme.startingHpOverride ?? baseHp) + itemHpBonus);
        const baseStam = normalizeStats ? 100 : skin.maxStamina;
        const maxStam = Math.round(baseStam * (item.staminaMod ?? 1.0));
        const worm: WormEntity = {
          id: wormId,
          teamId: tCfg.id,
          name: member.name || skin.name,
          ownerPlayerId: member.ownerPlayerId,
          ownerName: member.ownerName,
          botControlled: member.botControlled,
          skinId: skin.id,
          type: skin.type,
          x: pt.x,
          y: pt.y,
          prevX: pt.x,
          prevY: pt.y,
          vx: 0,
          vy: 0,
          facing: pt.x < WORLD_WIDTH * 0.5 ? 1 : -1,
          aimAngle: 0.35,
          hp: startHp,
          maxHp: startHp,
          displayHp: startHp,
          recentDamageTaken: 0,
          recentDamageTimer: 0,
          shieldActive: false,
          alive: true,
          drowned: false,
          grounded: true,
          tumbling: false,
          skidding: false,
          slopeAngle: this.terrain.getSlopeAngle(pt.x, pt.y + WORM_HALF_H),
          walkCycle: 0,
          animState: 'idle',
          hurtTimer: 0,
          status: { burnTurns: 0, poisonTurns: 0, paralyzeTurns: 0 },
          pendingDamage: 0,
          compensatedReady: !normalizeStats && Boolean(skin.firstHitDamageMod && skin.firstHitDamageMod < 1),
          normalized: normalizeStats || undefined,
          heldItem: member.heldItem ?? 'none',
          heldItemUsed: false,
          stamina: maxStam,
          maxStamina: maxStam,
          evolutionCharge: 0,
          evolved: false,
          hitByWormCounts: {},
          aimedAt: false,
          dyingPhase: 'none',
          dyingTimer: 0,
          isCharging: false,
          chargeRatio: 0,
          airSpinAngle: 0,
          rope: {
            active: false,
            anchorX: 0,
            anchorY: 0,
            length: 0,
            shooting: false,
            tipX: 0,
            tipY: 0,
            dirX: 0,
            dirY: 0,
          },
          dig: {
            active: false,
            remaining: 0,
            dirX: 1,
            dirY: 0,
            hitWormIds: new Set<string>(),
          },
        };
        this.worms.push(worm);
        this.wormById.set(wormId, worm);
        teamWormIds.push(wormId);
        if (isTutorial) this.tutorialSpawns.set(wormId, { x: pt.x, y: pt.y });
      }

      const ammo = createInitialAmmo();
      if (scheme.ammoOverrides) {
        for (const [k, v] of Object.entries(scheme.ammoOverrides)) {
          if (v !== undefined) ammo[k as WeaponId] = v;
        }
      }

      const teamObj: TeamState = {
        id: tCfg.id,
        name: tCfg.name,
        color: tCfg.color,
        controller: tCfg.controller,
        ammo,
        selectedWeapon: scheme.id === 'roper' ? 'vine_whip' : 'flamethrower',
        grenadeFuse: 3,
        airstrikeDirection: 1,
        turnsTaken: 0,
        nextWormIndex: 0,
        wormIds: teamWormIds,
        legendaryCharge: 0,
        legendaryTriggered: false,
        chessClockRemaining: this.config.chessClockEnabled
          ? Math.max(30, this.config.chessClockSeconds ?? 180)
          : undefined,
      };
      this.teams.push(teamObj);
      this.teamById.set(teamObj.id, teamObj);
    }

    this.stats.initTeams(this.teams);
    this.replayRecorder.start(this.config);
    // Randomize starting team deterministically, EXCEPT Quick Match (humanFirst) or Tutorial where player acts immediately!
    this.activeTeamIndex =
      this.teams.length > 0 ? spawnRng.int(0, this.teams.length - 1) : 0;
    if (this.config.humanFirst) {
      const humanIdx = this.teams.findIndex((t) => t.controller === 'human');
      if (humanIdx >= 0) this.activeTeamIndex = humanIdx;
    }
    if (isTutorial) {
      this.activeTeamIndex = this.getTutorialHumanTeamIndex();
      this.wind = 0;
    }
    this.selectNextWormForActiveTeam();

    const firstWorm = this.getActiveWorm();
    if (firstWorm) {
      this.camera.snapTo(firstWorm.x, firstWorm.y);
      this.targetCursorX = firstWorm.x;
      this.targetCursorY = Math.max(120, firstWorm.y - 60);
    }

    this.pushLog('¡Empieza el combate en PokéWorms!');
    this.turnMachine.startMatch();
    this.emitHudSnapshot();
  }

  // ==================== PUBLIC API ====================

  setInput(partial: Partial<InputState>): void {
    if (!partial || typeof partial !== 'object') return;
    if (partial.cancelCharge === true) {
      this.resetInputs(true);
      return;
    }
    if (partial.fireJustPressed === true) this.input.fireJustPressed = true;
    if (partial.fireJustReleased === true) this.input.fireJustReleased = true;
    if (partial.jumpForward === true) this.input.jumpForward = true;
    if (partial.jumpBack === true) this.input.jumpBack = true;
    if (typeof partial.left === 'boolean') this.input.left = partial.left;
    if (typeof partial.right === 'boolean') this.input.right = partial.right;
    if (typeof partial.up === 'boolean') this.input.up = partial.up;
    if (typeof partial.down === 'boolean') this.input.down = partial.down;
    if (typeof partial.fireHeld === 'boolean') this.input.fireHeld = partial.fireHeld;
    if (
      typeof partial.firePower === 'number' &&
      Number.isFinite(partial.firePower)
    ) {
      this.input.firePower = Math.max(0.05, Math.min(1, partial.firePower));
    }
  }

  resetInputs(cancelActiveCharge: boolean = false): void {
    this.input = {
      left: false,
      right: false,
      up: false,
      down: false,
      fireHeld: false,
      fireJustPressed: false,
      fireJustReleased: false,
      jumpForward: false,
      jumpBack: false,
      firePower: undefined,
      cancelCharge: false,
    };
    if (cancelActiveCharge && this.turnMachine.phase === 'CHARGING') {
      const w = this.getActiveWorm();
      if (w) {
        w.isCharging = false;
        w.chargeRatio = 0;
      }
      this.turnMachine.cancelChargingToControl();
    }
  }

  selectWeapon(weaponId: WeaponId, fromAI: boolean = false): boolean {
    const team = this.getActiveTeam();
    if (!team) return false;
    if (!fromAI && this.isActiveWormAI()) return false;
    if (
      this.turnMachine.phase !== 'PLAYER_CONTROL' &&
      this.turnMachine.phase !== 'TURN_INTRO'
    ) {
      return false;
    }
    const def = getWeaponById(weaponId);
    const scheme = getSchemeById(this.config.scheme);
    if (!scheme.unlockAllTurn1 && def.unlockTurn > Math.max(1, team.turnsTaken)) return false;
    if (!WeaponExecutor.hasAmmo(team, weaponId)) return false;
    team.selectedWeapon = weaponId;
    const activeW = this.getActiveWorm();
    if (activeW) {
      activeW.lastWeaponId = weaponId;
    }
    if (def.requiresTargetClick) {
      const w = this.getActiveWorm();
      if (w) {
        this.targetCursorX = w.x + w.facing * 90;
        this.targetCursorY = Math.max(100, w.y - 40);
      }
    }
    this.emitHudSnapshot();
    return true;
  }

  setGrenadeFuse(seconds: number, fromAI: boolean = false): void {
    if (!Number.isFinite(seconds)) return;
    const team = this.getActiveTeam();
    if (!team) return;
    if (!fromAI && this.isActiveWormAI()) return;
    team.grenadeFuse = Math.max(1, Math.min(5, Math.round(seconds)));
    this.emitHudSnapshot();
  }

  toggleAirstrikeDirection(fromAI: boolean = false): void {
    const team = this.getActiveTeam();
    if (!team) return;
    if (!fromAI && this.isActiveWormAI()) return;
    team.airstrikeDirection = (team.airstrikeDirection * -1) as 1 | -1;
    this.emitHudSnapshot();
  }

  setAirstrikeDirection(dir: 1 | -1, fromAI: boolean = false): void {
    const team = this.getActiveTeam();
    if (!team) return;
    if (!fromAI && this.isActiveWormAI()) return;
    team.airstrikeDirection = dir;
    this.emitHudSnapshot();
  }

  aimTowardWorldPoint(wx: number, wy: number): void {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    if (this.turnMachine.phase !== 'PLAYER_CONTROL') return;
    const team = this.getActiveTeam();
    if (!team || this.isActiveWormAI()) return;
    const worm = this.getActiveWorm();
    if (!worm || !worm.alive || worm.hp <= 0 || worm.rope.active) return;

    const dx = wx - worm.x;
    const dy = wy - (worm.y - 4);
    if (Math.hypot(dx, dy) < 12) return;
    worm.facing = dx >= 0 ? 1 : -1;
    const localAngle = -Math.atan2(dy, Math.abs(dx));
    if (!Number.isFinite(localAngle)) return;
    worm.aimAngle = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, localAngle));
  }

  handleMapClick(
    wx: number,
    wy: number,
    fromAI: boolean = false,
    angleOverride?: number,
  ): boolean {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return false;
    if (this.turnMachine.phase !== 'PLAYER_CONTROL') return false;
    const team = this.getActiveTeam();
    const worm = this.getActiveWorm();
    if (!team || !worm || !worm.alive || worm.hp <= 0) return false;
    if (!fromAI && this.isActiveWormAI()) return false;
    const weapon = getWeaponById(team.selectedWeapon);
    if (!weapon.requiresTargetClick) return false;

    if (weapon.id === 'thunder') {
      return this.weaponExecutor.executeThunder(
        this.getWeaponHost(),
        worm,
        team,
        wx,
        wy,
      );
    }
    if (weapon.id === 'teleport') {
      return this.weaponExecutor.executeTeleport(
        this.getWeaponHost(),
        worm,
        team,
        wx,
        wy,
      );
    }
    if (weapon.id === 'rock_girder') {
      const angle =
        typeof angleOverride === 'number' && Number.isFinite(angleOverride)
          ? ((angleOverride % Math.PI) + Math.PI) % Math.PI
          : this.girderAngle;
      return this.weaponExecutor.executeRockGirder(
        this.getWeaponHost(),
        worm,
        team,
        wx,
        wy,
        angle,
      );
    }
    return false;
  }

  rotateGirder(deltaRad: number): void {
    this.girderAngle = ((this.girderAngle + deltaRad) % Math.PI + Math.PI) % Math.PI;
  }

  /**
   * Aligns active worm to its OWN previous shot's facing & aim angle
   * so players can repeat or fine-tune their last shot without borrowing another worm's angle.
   */
  repeatLastShot(): boolean {
    if (this.turnMachine.phase !== 'PLAYER_CONTROL' || this.isActiveWormAI()) return false;
    const worm = this.getActiveWorm();
    const team = this.getActiveTeam();
    if (!worm || !team) return false;
    const rec = worm.lastShot;
    if (!rec || rec.aimAngle === undefined || rec.facing === undefined) {
      this.emitFloatingText(
        worm.x,
        worm.y - 36,
        'Sin disparo previo de este gusano',
        '#94A3B8',
        0.9,
      );
      return false;
    }
    worm.facing = rec.facing;
    worm.aimAngle = rec.aimAngle;
    if (WeaponExecutor.hasAmmo(team, rec.weaponId)) {
      team.selectedWeapon = rec.weaponId;
    }
    this.emitFloatingText(
      worm.x,
      worm.y - 36,
      `Ángulo anterior (${Math.round((rec.power ?? 0.5) * 100)}%)`,
      '#FACC15',
      0.92,
    );
    this.emitHudSnapshot(true);
    return true;
  }

  exportLocalSaveState(): SavedLocalMatch {
    const wormLastShots: Record<string, LastShotRecord> = {};
    for (const w of this.worms) {
      if (w.lastShot) {
        wormLastShots[w.id] = {
          weaponId: w.lastShot.weaponId,
          points: w.lastShot.points.map((pt) => ({ x: pt.x, y: pt.y })),
          impactX: w.lastShot.impactX,
          impactY: w.lastShot.impactY,
          facing: w.lastShot.facing,
          aimAngle: w.lastShot.aimAngle,
          power: w.lastShot.power,
        };
      }
    }
    return {
      version: SAVE_SCHEMA_VERSION,
      appVersion: SAVE_APP_VERSION,
      savedAt: Date.now(),
      config: this.config,
      turnCount: this.turnMachine.turnCount,
      roundCount: this.turnMachine.roundCount,
      activeTeamIndex: this.activeTeamIndex,
      wind: this.wind,
      waterLevel: this.waterLevel,
      suddenDeathActive: this.turnMachine.suddenDeathActive,
      suddenDeathVariant: this.suddenDeathVariant,
      timeOfDay: this.timeOfDay,
      combatLog: this.combatLog.map((e) => ({ ...e })),
      combatLogSeq: this.combatLogSeq,
      suddenDeathAnnounced: this.suddenDeathAnnounced,
      lastSuddenDeathRound: this.lastSuddenDeathRound,
      lastCrateRound: this.lastCrateDropRound,
      lastBiomeEventRound: this.lastBiomeEventRound,
      entityIdCounter: this.entityIdCounter,
      surfaceZoneNextId: this.surfaceZones.getNextId(),
      rngState: this.rng.getState(),
      stats: this.stats.exportState(),
      aiState: this.ai.exportState(),
      wormLastShots,
      replayState: this.replayRecorder.exportState(),
      wormExtras: this.exportWormExtras(),
      skillshots: this.skillshots.exportState(),
      firstBloodEmitted: this.firstBloodEmitted,
      pendingSpeechReplies: this.pendingSpeechReplies.map((r) => ({ ...r })),
      lastQuipBySkin: Object.fromEntries(this.lastQuipBySkin),
      elapsedTime: this.elapsedTime,
      terrainRle: encodeMaskRle(this.terrain.data),
      snapshot: this.getNetworkSnapshot(0),
    };
  }

  restoreLocalSaveState(saved: SavedLocalMatch): void {
    if (saved.terrainRle && saved.terrainRle.length > 0) {
      decodeMaskRle(saved.terrainRle, this.terrain.data);
      this.terrain.markCoarseDirty();
      this.terrainVersion += 1;
    }
    if (typeof saved.rngState === 'number' && Number.isFinite(saved.rngState)) {
      this.rng.setState(saved.rngState);
    }
    if (typeof saved.lastCrateRound === 'number') {
      this.lastCrateDropRound = saved.lastCrateRound;
    }
    if (typeof saved.lastBiomeEventRound === 'number') {
      this.lastBiomeEventRound = saved.lastBiomeEventRound;
    }
    if (typeof saved.lastSuddenDeathRound === 'number') {
      this.lastSuddenDeathRound = saved.lastSuddenDeathRound;
    }
    if (typeof saved.suddenDeathAnnounced === 'boolean') {
      this.suddenDeathAnnounced = saved.suddenDeathAnnounced;
    }
    if (typeof saved.entityIdCounter === 'number' && saved.entityIdCounter >= 1) {
      this.entityIdCounter = Math.floor(saved.entityIdCounter);
    }
    if (typeof saved.surfaceZoneNextId === 'number' && saved.surfaceZoneNextId >= 1) {
      this.surfaceZones.setNextId(saved.surfaceZoneNextId);
    }
    this.stats.restoreState(saved.stats);
    this.ai.restoreState(saved.aiState);
    this.replayRecorder.restoreState(saved.replayState);
    this.applyNetworkSnapshot(saved.snapshot);
    // Snap prevX/prevY to exact restored positions so frame 1 has zero interpolation jump,
    // and restore per-worm lastShot so "Repetir tiro" works immediately after resume!
    for (const w of this.worms) {
      w.prevX = w.x;
      w.prevY = w.y;
      const savedShot = saved.wormLastShots?.[w.id];
      if (savedShot) {
        w.lastShot = {
          ...savedShot,
          points: savedShot.points.map((pt) => ({ x: pt.x, y: pt.y })),
        };
      }
    }
    if (typeof saved.suddenDeathActive === 'boolean') {
      this.turnMachine.suddenDeathActive = saved.suddenDeathActive;
    }
    if (saved.suddenDeathVariant) this.suddenDeathVariant = saved.suddenDeathVariant;
    if (saved.timeOfDay) this.timeOfDay = saved.timeOfDay;
    if (Array.isArray(saved.combatLog)) this.combatLog = saved.combatLog.map((e) => ({ ...e }));
    if (typeof saved.combatLogSeq === 'number') this.combatLogSeq = saved.combatLogSeq;
    this.skillshots.restoreState(saved.skillshots);
    if (typeof saved.firstBloodEmitted === 'boolean') this.firstBloodEmitted = saved.firstBloodEmitted;
    if (Array.isArray(saved.pendingSpeechReplies)) {
      this.pendingSpeechReplies = saved.pendingSpeechReplies.map((r) => ({ ...r }));
    }
    if (saved.lastQuipBySkin) this.lastQuipBySkin = new Map(Object.entries(saved.lastQuipBySkin));
    if (typeof saved.elapsedTime === 'number' && Number.isFinite(saved.elapsedTime)) {
      // lastDamagedAt timestamps are relative to elapsedTime (kill-credit windows must keep working)
      this.elapsedTime = saved.elapsedTime;
    }
    this.restoreWormExtras(saved.wormExtras);
    this.emitHudSnapshot(true);
  }

  private exportWormExtras(): Record<string, SavedWormExtras> {
    const out: Record<string, SavedWormExtras> = {};
    for (const w of this.worms) {
      out[w.id] = {
        lastDamagedByTeamId: w.lastDamagedByTeamId,
        lastDamagedByWormId: w.lastDamagedByWormId,
        lastDamagedAt: w.lastDamagedAt,
        dyingKillerTeamId: w.dyingKillerTeamId,
        displayHp: w.displayHp,
        lastWeaponId: w.lastWeaponId,
        tombstoneX: w.tombstoneX,
        tombstoneY: w.tombstoneY,
        tombstoneVx: w.tombstoneVx,
        tombstoneVy: w.tombstoneVy,
        tombstoneAngle: w.tombstoneAngle,
        tombstoneGrounded: w.tombstoneGrounded,
      };
    }
    return out;
  }

  private restoreWormExtras(extras: Record<string, SavedWormExtras> | undefined): void {
    for (const w of this.worms) {
      const ex = extras?.[w.id];
      if (!ex) {
        // Older saves: at least stop HP bars from animating down from full health on load
        w.displayHp = w.hp;
        continue;
      }
      w.lastDamagedByTeamId = ex.lastDamagedByTeamId;
      w.lastDamagedByWormId = ex.lastDamagedByWormId;
      w.lastDamagedAt = ex.lastDamagedAt;
      w.dyingKillerTeamId = ex.dyingKillerTeamId;
      w.displayHp = typeof ex.displayHp === 'number' ? ex.displayHp : w.hp;
      w.lastWeaponId = ex.lastWeaponId;
      if (typeof ex.tombstoneX === 'number') w.tombstoneX = ex.tombstoneX;
      if (typeof ex.tombstoneY === 'number') w.tombstoneY = ex.tombstoneY;
      w.tombstoneVx = ex.tombstoneVx;
      w.tombstoneVy = ex.tombstoneVy;
      w.tombstoneAngle = ex.tombstoneAngle;
      w.tombstoneGrounded = ex.tombstoneGrounded;
    }
  }

  /**
   * Cheap integrity check used by the server after an exception interrupted a handler:
   * returns a description of the first corrupted value, or null when the state is sane.
   */
  findStateCorruption(): string | null {
    const validPhases: readonly string[] = [
      'TURN_INTRO', 'PLAYER_CONTROL', 'CHARGING', 'ACTION_ACTIVE', 'RETREAT', 'SETTLING',
      'DAMAGE_RESOLUTION', 'CRATE_DROP', 'SUDDEN_DEATH_UPDATE', 'VICTORY_CHECK', 'MATCH_OVER',
    ];
    if (!validPhases.includes(this.turnMachine.phase)) return `phase=${this.turnMachine.phase}`;
    if (!Number.isFinite(this.waterLevel) || !Number.isFinite(this.wind)) return 'water/wind not finite';
    for (const w of this.worms) {
      if (![w.x, w.y, w.vx, w.vy, w.hp].every(Number.isFinite)) return `worm ${w.id} has non-finite values`;
    }
    for (const p of this.projectiles) {
      if (![p.x, p.y, p.vx, p.vy].every(Number.isFinite)) return `projectile ${p.id} has non-finite values`;
    }
    if (this.activeTeamIndex < 0 || this.activeTeamIndex >= this.teams.length) return 'activeTeamIndex out of range';
    return null;
  }

  centerCameraOnActiveWorm(): void {
    const worm = this.getActiveWorm();
    if (worm && worm.alive) {
      this.camera.follow(worm.x, worm.y, true);
    }
  }

  getActiveTeam(): TeamState | undefined {
    return this.teams[this.activeTeamIndex];
  }

  getActiveWorm(): WormEntity | undefined {
    if (this.activeWormCache && this.activeWormCache.id === this.activeWormId) {
      return this.activeWormCache;
    }
    this.activeWormCache = this.wormById.get(this.activeWormId);
    return this.activeWormCache;
  }

  getLocalChargeRatio(): number {
    const w = this.getActiveWorm();
    return w && w.isCharging ? Math.max(0.15, Math.min(1, w.chargeRatio)) : 0.5;
  }

  tick(realDt: number): void {
    if (this.paused) return;
    const clampedRealDt = Math.min(0.06, Math.max(0, realDt));

    if (this.remoteControlled) {
      // Allow up to +35ms of bounded render-delay extrapolation if a 20Hz packet arrives late
      // so moving worms & projectiles glide smoothly instead of freezing!
      const maxElapsed = this.remoteSnapshotInterval + 0.035;
      this.remoteInterpolateElapsed = Math.min(
        maxElapsed,
        this.remoteInterpolateElapsed + clampedRealDt,
      );
      this.elapsedTime += clampedRealDt;
      // Flush trailing online HUD update once the 95ms throttle window expires (never stale for 1s!)
      if (this.pendingOnlineHudFlush) {
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (nowMs - this.lastOnlineHudEmitAt >= 95) {
          this.pendingOnlineHudFlush = false;
          this.emitHudSnapshot(false);
        }
      }
      // Local client-side prediction for own worm movement, aiming & charge bar (0ms feel!)
      // Also advance local countdown timers smoothly between server deltas!
      if (this.turnMachine.phase === 'PLAYER_CONTROL' && this.turnMachine.turnTimer > 0) {
        this.turnMachine.turnTimer = Math.max(0, this.turnMachine.turnTimer - clampedRealDt);
      }
      this.predictLocalControls(clampedRealDt);
      this.updateCameraFocus(clampedRealDt);
      return;
    }

    // Hitstop micro-freeze on heavy/super-effective impacts (visual juice without breaking determinism)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - clampedRealDt);
      this.camera.update(clampedRealDt);
      return;
    }

    // Kill-Cam micro slow-motion (0.38s real time at 0.25x simulation speed!)
    let timeScale = 1.0;
    if (this.killCamTimer > 0) {
      this.killCamTimer = Math.max(0, this.killCamTimer - clampedRealDt);
      timeScale = 0.25;
      if (this.killCamTimer <= 0) {
        this.camera.targetZoom = this.killCamPrevZoom;
        this.emitHudSnapshot(true);
      }
    }

    this.accumulator += clampedRealDt * timeScale;

    // Cap to at most 4 sub-steps per frame and clamp (never zero!) remainder so slow devices keep normal speed
    let steps = 0;
    this.inTickLoop = true;
    try {
      while (this.accumulator >= FIXED_DT && steps < 4) {
        this.fixedStep(FIXED_DT, true);
        this.accumulator -= FIXED_DT;
        steps++;
      }
    } finally {
      this.inTickLoop = false;
    }
    if (this.accumulator > FIXED_DT * 2.5) {
      this.accumulator = FIXED_DT * 2.5;
    }

    // Update smooth camera interpolation at display refresh rate
    this.updateCameraFocus(clampedRealDt);
  }

  /**
   * Instant client-side prediction for local player's own worm in online matches:
   * walking, facing, aiming, and power charging respond with 0ms latency while server stays authoritative.
   */
  private predictLocalControls(dt: number): void {
    if (!this.localPlayerId || !this.canPlayerControl(this.localPlayerId)) return;
    const phase = this.turnMachine.phase;
    if (phase !== 'PLAYER_CONTROL' && phase !== 'CHARGING' && phase !== 'RETREAT') return;
    const worm = this.getActiveWorm();
    const team = this.getActiveTeam();
    if (!worm || !team || !worm.alive || worm.hp <= 0 || worm.rope.active || worm.dig.active) return;

    const weapon = getWeaponById(team.selectedWeapon);
    if (phase === 'CHARGING' || worm.isCharging) {
      if (this.input.fireHeld) {
        worm.isCharging = true;
        worm.chargeRatio = Math.min(1, worm.chargeRatio + dt * 0.92);
      }
      return;
    }

    if (worm.grounded && Math.abs(worm.vx) < 25) {
      const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      if (moveDir !== 0) {
        const res = applyWormWalkStep({
          worm,
          moveDir: moveDir as -1 | 1,
          dt,
          terrain: this.terrain,
          surfaceZones: this.surfaceZones,
          normalizeStats: Boolean(this.config.normalizeStats),
          consumeStamina: false,
          syncPrev: true,
        });
        if (res.moved) {
          worm.animState = 'walk';
        }
      }
    }

    if (phase === 'PLAYER_CONTROL' && !weapon.requiresTargetClick) {
      const aimSpeed = 1.65;
      if (this.input.up) {
        worm.aimAngle = Math.min(Math.PI * 0.48, worm.aimAngle + aimSpeed * dt);
      }
      if (this.input.down) {
        worm.aimAngle = Math.max(-Math.PI * 0.48, worm.aimAngle - aimSpeed * dt);
      }
    }
  }

  fixedStep(dt: number = FIXED_DT, skipCameraUpdate: boolean = false): void {
    // Decrement killCamTimer inside fixedStep when driven directly (e.g. authoritative server!)
    // and apply 0.25x slow-motion by simulating every 4th server step while kill-cam is active!
    if (!this.inTickLoop && this.killCamTimer > 0) {
      this.killCamTimer = Math.max(0, this.killCamTimer - dt);
      if (this.killCamTimer <= 0) {
        this.killCamSubstepSkip = 0;
        this.camera.targetZoom = this.killCamPrevZoom;
        this.hudDirty = true;
      } else {
        this.killCamSubstepSkip = (this.killCamSubstepSkip + 1) & 3;
        if (this.killCamSubstepSkip !== 0) {
          this.elapsedTime += dt * 0.25;
          return;
        }
      }
    }

    this.elapsedTime += dt;
    this.replayRecorder.stepTick();
    if (this.tickerTimer > 0 && this.tickerText) {
      this.tickerTimer -= dt;
      if (this.tickerTimer <= 0) {
        this.tickerText = '';
        this.hudDirty = true;
      }
    }
    this.enforceTutorialHpFloor();

    // Capture previous worm coordinates BEFORE walking, digging, or physics so 120/144Hz interpolation is silky smooth!
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      if (w.alive) {
        w.prevX = w.x;
        w.prevY = w.y;
      }
    }

    // Resolve deferred crate-drop skip safely outside onPhaseEnter
    if (this.pendingCrateSkip && this.turnMachine.phase === 'CRATE_DROP') {
      this.pendingCrateSkip = false;
      this.turnMachine.notifyCrateSettled();
    }

    this.turnMachine.update(dt);

    // Update speech bubbles (O(1) swap-remove, zero splice!)
    let sbWrite = 0;
    for (let i = 0; i < this.speechBubbles.length; i++) {
      const b = this.speechBubbles[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      const host = this.wormById.get(b.wormId);
      if (host && host.alive) {
        b.prevX = b.x;
        b.prevY = b.y;
        b.x = host.x;
        b.y = host.y;
      }
      if (sbWrite !== i) {
        this.speechBubbles[sbWrite] = b;
      }
      sbWrite++;
    }
    this.speechBubbles.length = sbWrite;

    // Fire scheduled 2-worm conversation replies once their delay elapses
    if (this.pendingSpeechReplies.length > 0) {
      let prWrite = 0;
      for (let i = 0; i < this.pendingSpeechReplies.length; i++) {
        const rep = this.pendingSpeechReplies[i];
        rep.delay -= dt;
        if (rep.delay <= 0) {
          const responder = this.wormById.get(rep.wormId);
          if (responder && responder.alive && responder.hp > 0) {
            this.spawnSpeechBubble(responder, rep.text, rep.duration, rep.color);
          }
          continue;
        }
        if (prWrite !== i) {
          this.pendingSpeechReplies[prWrite] = rep;
        }
        prWrite++;
      }
      this.pendingSpeechReplies.length = prWrite;
    }

    // Drive sequential dramatic KO countdowns (one worm at a time -> last words -> self-detonation!)
    if (this.aimPanicCooldown > 0) this.aimPanicCooldown = Math.max(0, this.aimPanicCooldown - dt);
    this.updateAimPanicAndChessClock(dt);
    this.updateDyingSequence(dt);

    const activeTeam = this.getActiveTeam();
    const activeWorm = this.getActiveWorm();

    if (
      activeTeam &&
      activeWorm &&
      activeWorm.alive &&
      activeWorm.hp > 0 &&
      (this.turnMachine.phase === 'PLAYER_CONTROL' ||
        this.turnMachine.phase === 'CHARGING' ||
        this.turnMachine.phase === 'RETREAT' ||
        this.turnMachine.phase === 'ACTION_ACTIVE')
    ) {
      let frameInput = this.input;
      const isAI = this.isActiveWormAI();
      const effectiveAiController =
        activeTeam.controller !== 'human' ? activeTeam.controller : 'ai_trainer';

      if (
        isAI &&
        (this.turnMachine.phase === 'PLAYER_CONTROL' ||
          this.turnMachine.phase === 'CHARGING')
      ) {
        const aiCmd = this.ai.update({
          dt,
          turnCount: this.turnMachine.turnCount,
          controller: effectiveAiController,
          worm: activeWorm,
          team: activeTeam,
          worms: this.worms,
          terrain: this.terrain,
          wind: this.wind,
          weather: this.weather,
          waterLevel: this.waterLevel,
          rng: this.aiRng,
          isCharging: activeWorm.isCharging,
          crates: this.crates,
          surfaceZones: this.surfaceZones,
        });
        if (aiCmd.selectWeapon) this.selectWeapon(aiCmd.selectWeapon, true);
        if (aiCmd.setGrenadeFuse) this.setGrenadeFuse(aiCmd.setGrenadeFuse, true);
        if (aiCmd.setAirstrikeDir) {
          this.setAirstrikeDirection(aiCmd.setAirstrikeDir, true);
        }
        if (aiCmd.clickMapAt) {
          const ok = this.handleMapClick(
            aiCmd.clickMapAt.x,
            aiCmd.clickMapAt.y,
            true,
          );
          if (!ok) {
            this.ai.notifyClickFailed();
          }
        }
        frameInput = aiCmd.input;
      } else if (isAI && this.turnMachine.phase === 'RETREAT') {
        frameInput = this.ai.updateRetreat(
          effectiveAiController,
          activeWorm,
          dt,
          this.terrain,
          this.waterLevel,
          this.wind,
          this.weather,
        );
      } else if (isAI) {
        frameInput = {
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

      this.processWormControls(activeWorm, activeTeam, frameInput, dt);
    }

    this.input.fireJustPressed = false;
    this.input.fireJustReleased = false;
    this.input.jumpForward = false;
    this.input.jumpBack = false;
    this.input.firePower = undefined;
    this.input.cancelCharge = false;

    const host = this.getWeaponHost();
    this.weaponExecutor.updateDigging(host, activeWorm, dt);
    this.weaponExecutor.updateHyperBeam(host, dt);
    this.weaponExecutor.updatePendingLightnings(host, dt);

    this.updateProjectiles(dt);
    this.updateWorms(dt);
    this.updateCrates(dt);
    if (this.fallingChunks.length > 0) {
      this.updateFallingChunks(dt);
    }
    if (!skipCameraUpdate) {
      this.updateCameraFocus(dt);
    }

    // Dirty-checked HUD updates (max ~10Hz, skips React re-render when unchanged!)
    this.hudEmitTimer += dt;
    if (this.hudDirty || this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.hudDirty = false;
      this.emitHudSnapshot(false);
    }
  }

  // ==================== TURN PHASE LIFECYCLE ====================

  private handlePhaseEnter(phase: TurnPhase, prevPhase: TurnPhase): void {
    const activeTeam = this.getActiveTeam();
    const activeWorm = this.getActiveWorm();

    if (phase === 'VICTORY_CHECK') {
      this.flushPendingZeroHpKOs();
    } else if (phase === 'TURN_INTRO') {
      // Critical: always clear any held input on turn transition so the next worm never walks stuck!
      this.resetInputs(true);
      this.flushPendingZeroHpKOs();
      if (prevPhase === 'VICTORY_CHECK') {
        this.rotateToNextAliveTeamAndWorm();
      }
      this.ai.reset();
      this.lastShotWeaponNoRetreat = false;
      this.usingKeyboardTarget = false;
      this.turnActionFired = false;
      this.turnDamageDealt = 0;

      // Increment team turn counter & compute fair round count
      this.skillshots.onTurnStart();
      this.stats.recordTurnHpSnapshot(this.turnMachine.turnCount, this.teams, this.worms);
      const team = this.getActiveTeam();
      if (team) {
        team.turnsTaken += 1;
        const aliveTeams = this.teams.filter((t) =>
          this.worms.some((w) => w.teamId === t.id && w.alive && w.hp > 0),
        );
        if (aliveTeams.length > 0) {
          const minTurns = Math.min(...aliveTeams.map((t) => t.turnsTaken));
          this.turnMachine.setRoundCount(Math.max(1, minTurns));
        }
      }

      const disableRng = Boolean(this.config.disableRng || getSchemeById(this.config.scheme).disableRng);
      this.wind = this.config.tutorial ? 0 : Math.round(this.rng.range(-100, 100));

      // Advance weather forecast & surface zones (fire spread, bush sprout, hail freeze)
      if (!disableRng && this.config.weatherEnabled !== false && this.turnMachine.turnCount > 1) {
        this.weatherTurnsLeft -= 1;
        if (this.weatherTurnsLeft <= 0) {
          const pool = BIOME_WEATHER_POOL[this.config.biome] ?? ['clear'];
          const next = this.nextWeather;
          this.nextWeather = this.rng.pick(pool);
          this.applyWeatherChange(next, 3);
        }
      }
      const zoneAdv = this.surfaceZones.advanceTurn({
        weather: this.weather,
        terrain: this.terrain,
        waterLevel: this.waterLevel,
      });
      if (zoneAdv.propagatedFireX !== undefined && zoneAdv.propagatedFireY !== undefined && !this.config.demoMode) {
        const nearbyGrass = this.worms.find(
          (w) =>
            w.alive &&
            w.type === 'grass' &&
            Math.hypot(w.x - zoneAdv.propagatedFireX!, w.y - zoneAdv.propagatedFireY!) < 150,
        );
        if (nearbyGrass) {
          this.spawnSpeechBubble(nearbyGrass, this.dialogueRng.pick(FIRE_REACTION_QUIPS), 2.0);
        }
      }

      // Chess clock increment at start of team's turn
      if (team && this.config.chessClockEnabled && team.chessClockRemaining !== undefined) {
        if (team.turnsTaken > 1) {
          team.chessClockRemaining += this.config.chessClockIncrement ?? 8;
        }
      }

      // Periodic Biome Events (every 3 rounds starting at round 3; disabled in No-RNG competitive mode)
      const curRound = this.turnMachine.roundCount;
      if (!disableRng && !this.config.tutorial && curRound >= 3 && curRound - this.lastBiomeEventRound >= 3) {
        this.lastBiomeEventRound = curRound;
        this.triggerBiomeEvent();
      }

      const worm = this.getActiveWorm();
      // Guard against 0-HP worm starting a turn (properly finalize KO/tombstone & switch to living teammate!)
      if (!worm || !worm.alive || worm.hp <= 0) {
        this.flushPendingZeroHpKOs();
        this.selectNextWormForActiveTeam();
      }
      const verifiedWorm = this.getActiveWorm();
      if (team && verifiedWorm && verifiedWorm.alive && verifiedWorm.hp > 0) {
        const worm = verifiedWorm;
        const activeSkin = getSkinById(worm.skinId);
        // Refill movement stamina every turn (normalized in Ranked so species don't differ)
        worm.stamina = worm.maxStamina || (worm.normalized ? 100 : activeSkin.maxStamina);
        // Restore this worm's remembered last weapon if still unlocked and has ammo!
        if (worm.lastWeaponId) {
          const prevDef = getWeaponById(worm.lastWeaponId);
          const schemeDef = getSchemeById(this.config.scheme);
          const unlocked =
            schemeDef.unlockAllTurn1 || prevDef.unlockTurn <= Math.max(1, team.turnsTaken);
          if (unlocked && WeaponExecutor.hasAmmo(team, worm.lastWeaponId)) {
            team.selectedWeapon = worm.lastWeaponId;
          }
        }
        this.ensureValidSelectedWeapon(team);
        const ownerSuffix =
          worm.ownerName && worm.ownerName !== worm.name
            ? ` · ${worm.ownerName}`
            : worm.botControlled
              ? ' · CPU'
              : '';
        this.bannerText = `Turno de ${worm.name}${ownerSuffix} (${team.name})`;
        this.bannerColor = team.color;
        this.camera.follow(worm.x, worm.y, true);
        this.targetCursorX = worm.x + worm.facing * 90;
        this.targetCursorY = Math.max(120, worm.y - 40);
        this.emitEvent({
          type: 'turn_start',
          x: worm.x,
          y: worm.y,
          wormId: worm.id,
          teamId: team.id,
          skinId: worm.skinId,
          isEnemyTurn: team.controller !== 'human' || Boolean(worm.botControlled),
        });

        // Turn-start dialogue: 2-worm back-and-forth conversations, type rivalries, or non-repeating species quips!
        this.stats.onNewTurn();
        if (!this.config.demoMode && this.dialogueRng.chance(0.82)) {
          const nearestEnemy = this.worms
            .filter((w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId)
            .sort((a, b) => Math.hypot(a.x - worm.x, a.y - worm.y) - Math.hypot(b.x - worm.x, b.y - worm.y))[0];
          const nearestAlly = this.worms
            .filter((w) => w.alive && w.hp > 0 && w.teamId === worm.teamId && w.id !== worm.id)
            .sort((a, b) => Math.hypot(a.x - worm.x, a.y - worm.y) - Math.hypot(b.x - worm.x, b.y - worm.y))[0];

          const useConversation = (nearestEnemy || nearestAlly) && this.dialogueRng.chance(0.46);
          if (useConversation) {
            const talkToAlly = Boolean(nearestAlly && (!nearestEnemy || this.dialogueRng.chance(0.24)));
            const partner = talkToAlly ? nearestAlly! : nearestEnemy!;
            const exchange = pickBanterConversation(
              worm.skinId,
              worm.type,
              partner.skinId,
              partner.type,
              talkToAlly,
              () => this.dialogueRng.next(),
            );
            // Start talking once the turn-intro banner has cleared so bubbles never overlap it
            this.scheduleSpeechReply(worm.id, exchange.lineA, TURN_START_DIALOGUE_DELAY, 2.5);
            this.scheduleSpeechReply(partner.id, exchange.lineB, TURN_START_DIALOGUE_DELAY + 1.45, 2.5);
          } else {
            const rivalLine =
              nearestEnemy && this.dialogueRng.chance(0.36)
                ? pickRivalryQuip(worm.type, nearestEnemy.type, () => this.dialogueRng.next())
                : null;
            if (rivalLine) {
              this.scheduleSpeechReply(worm.id, rivalLine, TURN_START_DIALOGUE_DELAY, 2.4);
            } else {
              const quips = SPECIES_TURN_QUIPS[worm.skinId] ?? SPECIES_TURN_QUIPS.charizorm;
              const prevLine = this.lastQuipBySkin.get(worm.skinId);
              let picked = this.dialogueRng.pick(quips);
              if (picked === prevLine && quips.length > 1) {
                picked = quips[(quips.indexOf(picked) + 1) % quips.length];
              }
              this.lastQuipBySkin.set(worm.skinId, picked);
              this.scheduleSpeechReply(worm.id, picked, TURN_START_DIALOGUE_DELAY, 2.4);
            }
          }
        }

        // Generalized Species Sustain Passives (Venuworm, Celeworm, Gardeworm, Sylveworm, Togeworm, Torterworm, Jigglyworm)
        if (activeSkin.turnHealAmount && activeSkin.turnHealAmount > 0 && worm.hp < worm.maxHp) {
          const groundOk =
            !activeSkin.turnHealNeedsIntactGround ||
            (worm.grounded &&
              this.terrain.hasGroundSupport(worm.x, worm.y + WORM_HALF_H + 2, 6));
          if (groundOk) {
            const heal = Math.min(activeSkin.turnHealAmount, worm.maxHp - worm.hp);
            worm.hp += heal;
            this.emitFloatingText(
              worm.x,
              worm.y - 32,
              `+${heal} HP ${activeSkin.passiveName}`,
              '#4ADE80',
              1.0,
            );
            this.pushLog(`${worm.name} recuperó +${heal} HP con ${activeSkin.passiveName}.`);
          }
        }

        // Held Item — Restos (Leftovers): +5 HP every turn
        const item = getHeldItemById(worm.heldItem);
        if (item.turnHeal > 0 && !worm.heldItemUsed && worm.hp < worm.maxHp) {
          const heal = Math.min(item.turnHeal, worm.maxHp - worm.hp);
          worm.hp += heal;
          this.emitFloatingText(worm.x, worm.y - 46, `+${heal} HP Restos`, '#4ADE80', 0.9);
        }

        // Sunny Day heals Grass worms +3 HP
        if (this.weather === 'sun' && worm.type === 'grass' && worm.hp < worm.maxHp) {
          const heal = Math.min(3, worm.maxHp - worm.hp);
          worm.hp += heal;
          this.emitFloatingText(worm.x, worm.y - 58, `+${heal} HP Sol`, '#FACC15', 0.85);
        }

        // Ghost near tombstone gains +12 Evolution Charge ("Alma Cargada")
        if (worm.type === 'ghost') {
          const nearTomb = this.worms.some(
            (w) =>
              !w.alive &&
              w.tombstoneX !== undefined &&
              w.tombstoneY !== undefined &&
              Math.hypot(w.tombstoneX - worm.x, w.tombstoneY - worm.y) <= 95,
          );
          if (nearTomb) {
            this.grantEvolutionCharge(worm, 12);
            this.emitFloatingText(worm.x, worm.y - 48, '👻 Alma Cargada', '#C084FC', 0.9);
          }
        }
      }
    } else if (phase === 'PLAYER_CONTROL') {
      this.bannerText = null;
      const curW = this.getActiveWorm();
      if (!curW || !curW.alive || curW.hp <= 0) {
        // Select a living teammate BEFORE finalizing the 0-HP KO so its tombstone detonation
        // never triggers onActiveWormDamaged() and cancels the team's turn!
        this.selectNextWormForActiveTeam();
        if (this.activeWormId === curW?.id) {
          this.activeWormId = '';
          this.activeWormCache = undefined;
        }
        this.flushPendingZeroHpKOs();
        let replacement = this.getActiveWorm();
        if (!replacement || !replacement.alive || replacement.hp <= 0) {
          this.selectNextWormForActiveTeam();
          replacement = this.getActiveWorm();
        }
        const team = this.getActiveTeam();
        if (team && replacement && replacement.alive && replacement.hp > 0) {
          replacement.stamina =
            replacement.maxStamina ||
            (replacement.normalized ? 100 : getSkinById(replacement.skinId).maxStamina);
          this.ensureValidSelectedWeapon(team);
          this.camera.follow(replacement.x, replacement.y, true);
          this.targetCursorX = replacement.x + replacement.facing * 90;
          this.targetCursorY = Math.max(120, replacement.y - 40);
        } else {
          this.turnMachine.transitionTo('SETTLING', 0.2);
          return;
        }
      }
    } else if (phase === 'RETREAT') {
      this.bannerText = '¡RETIRADA!';
      this.bannerColor = '#F59E0B';
      if (activeWorm && activeWorm.alive && activeWorm.hp > 0) {
        this.camera.follow(activeWorm.x, activeWorm.y, true);
      }
      this.maybeTriggerMissTaunt(activeWorm);
    } else if (phase === 'SETTLING') {
      this.resetInputs(true);
      this.bannerText = null;
      if (activeWorm) {
        activeWorm.isCharging = false;
        activeWorm.chargeRatio = 0;
        activeWorm.rope.active = false;
        activeWorm.dig.active = false;
      }
      this.maybeTriggerMissTaunt(activeWorm);
    } else if (phase === 'DAMAGE_RESOLUTION') {
      // Clear paralysis only if it wasn't just applied this very turn
      if (
        activeWorm &&
        activeWorm.status.paralyzeTurns > 0 &&
        activeWorm.status.paralyzeAppliedTurn !== this.turnMachine.turnCount
      ) {
        activeWorm.status.paralyzeTurns = Math.max(
          0,
          activeWorm.status.paralyzeTurns - 1,
        );
      }

      // Tick Burn / Poison ONLY on the team that just finished its turn (fair with 3-4 teams!)
      const ticks = CombatResolver.resolveStatusTicks(this.worms, activeTeam?.id);
      for (const tick of ticks) {
        const w = this.worms.find((x) => x.id === tick.wormId);
        if (!w) continue;
        if (tick.ownerTeamId) {
          this.stats.recordDamage(tick.ownerTeamId, undefined, w.teamId, tick.damage, false);
          w.lastDamagedByTeamId = tick.ownerTeamId;
          w.lastDamagedAt = this.elapsedTime;
        }
        const label =
          tick.status === 'burn'
            ? `-${tick.damage} Quemadura`
            : `-${tick.damage} Veneno`;
        const color = tick.status === 'burn' ? '#FB923C' : '#C084FC';
        this.emitFloatingText(w.x, w.y - 26, label, color, 1.0);
        this.emitEvent({
          type: 'status_tick',
          statusKind: tick.status,
          x: w.x,
          y: w.y,
          wormId: w.id,
        });
      }

      // Sandstorm chip damage (-4 HP to non-Rock worms of the team that just acted)
      const wDef = getWeatherById(this.weather);
      if (wDef.chipDamagePerTurn > 0 && activeTeam) {
        for (const w of this.worms) {
          if (!w.alive || w.hp <= 0 || w.teamId !== activeTeam.id) continue;
          if (wDef.chipImmuneType && w.type === wDef.chipImmuneType) continue;
          w.hp = Math.max(0, w.hp - wDef.chipDamagePerTurn);
          w.compensatedReady = false;
          this.emitFloatingText(
            w.x,
            w.y - 32,
            `-${wDef.chipDamagePerTurn} Arena`,
            '#D97706',
            0.9,
          );
        }
      }

      // Surface zone hazards on worms of the acting team (Fire / Steam / Toxic puddles)
      if (activeTeam) {
        for (const w of this.worms) {
          if (!w.alive || w.hp <= 0 || w.teamId !== activeTeam.id) continue;
          const zones = this.surfaceZones.getZonesAt(w.x, w.y, 8);
          for (const z of zones) {
            if (z.kind === 'fire' && !getSkinById(w.skinId).immuneToBurn) {
              w.hp = Math.max(0, w.hp - 6);
              CombatResolver.applyStatus(w, 'burn', z.ownerTeamId, this.turnMachine.turnCount);
              this.emitFloatingText(w.x, w.y - 28, '-6 Fuego', '#F97316', 0.95);
            } else if (z.kind === 'steam') {
              w.hp = Math.max(0, w.hp - 5);
              this.emitFloatingText(w.x, w.y - 28, '-5 Vapor', '#E2E8F0', 0.9);
            } else if (z.kind === 'toxic' && w.status.poisonTurns <= 0) {
              if (CombatResolver.applyStatus(w, 'poison', z.ownerTeamId, this.turnMachine.turnCount)) {
                this.emitFloatingText(w.x, w.y - 28, '¡Tóxico!', '#C084FC', 0.9);
              }
            }
          }
        }
      }

      // Kick off sequential dramatic 1-by-1 KOs for any 0 HP worms!
      this.enforceTutorialHpFloor();
      this.startNextPendingKO();
    } else if (phase === 'CRATE_DROP') {
      this.lastCrateDropRound = this.turnMachine.roundCount;
      this.spawnRandomCrate();
    } else if (phase === 'SUDDEN_DEATH_UPDATE') {
      const sdLabel = SuddenDeathManager.getVariantLabel(this.suddenDeathVariant, 'es');
      if (!this.suddenDeathAnnounced) {
        this.suddenDeathAnnounced = true;
        this.bannerText =
          this.config.suddenDeathTurn > 0
            ? `¡MUERTE SÚBITA! ${sdLabel.toUpperCase()}`
            : `¡LÍMITE DE RONDAS! ${sdLabel.toUpperCase()}`;
        this.bannerColor = '#EF4444';
        this.pushLog(`¡MUERTE SÚBITA (${sdLabel})! Los supervivientes pierden energía cada ronda.`);
        this.emitEvent({ type: 'sudden_death', text: this.suddenDeathVariant });
      }
      // Advance variant effects & HP attrition ONCE per full round (fair for 2, 3, and 4 teams!)
      const curRound = this.turnMachine.roundCount;
      if (curRound > this.lastSuddenDeathRound) {
        this.lastSuddenDeathRound = curRound;
        const sdStep = SuddenDeathManager.stepRound(
          this.suddenDeathVariant,
          this.rng,
          this.terrain,
          this.waterLevel,
        );
        this.waterLevel = Math.max(60, this.waterLevel - sdStep.waterRisePx);
        this.bannerText = sdStep.bannerText;
        this.bannerColor = '#EF4444';
        if (sdStep.forcedWeather) {
          this.applyWeatherChange(sdStep.forcedWeather, 3, sdStep.bannerText);
        }
        if (sdStep.windBoost !== undefined) {
          this.wind = Math.max(-100, Math.min(100, Math.round(sdStep.windBoost)));
        }
        if (sdStep.crumbleBlasts.length > 0) {
          const hpBefore = new Map(this.worms.map((w) => [w.id, w.hp]));
          for (const b of sdStep.crumbleBlasts) {
            this.triggerExplosion({
              cx: b.x,
              cy: b.y,
              blastRadius: b.radius,
              baseDamage: 16,
              weaponKnockback: 0.9,
              attackType: 'neutral_mine',
              weaponId: 'mine',
              destroysTerrain: true,
            });
          }
          // Environmental tremors: a worm they hurt must not credit its KO to whoever shot it earlier
          for (const w of this.worms) {
            if ((hpBefore.get(w.id) ?? w.hp) > w.hp) {
              w.lastDamagedByTeamId = undefined;
              w.lastDamagedByWormId = undefined;
              w.dyingKillerTeamId = undefined;
            }
          }
        }
        this.camera.triggerShake(7, 0.45);
        for (const w of this.worms) {
          if (!w.alive) continue;
          if (w.hp > 1) {
            const loss = Math.min(10, w.hp - 1);
            w.hp -= loss;
            w.compensatedReady = false;
          }
          if (w.y >= this.waterLevel + 4) {
            this.drownWorm(w, true);
          }
        }
      }
    } else if (phase === 'MATCH_OVER') {
      this.resetInputs(true);
      this.stats.recordTurnHpSnapshot(this.turnMachine.turnCount, this.teams, this.worms);
      this.matchSummary = {
        ...this.stats.buildSummary(
          this.teams,
          this.worms,
          this.turnMachine.turnCount,
        ),
        combosTriggered: this.combosTriggered,
        wormsEvolved: this.wormsEvolved,
        skillshotBonusXp: this.skillshots.totalBonusXp,
        isDailyChallenge: this.config.isDailyChallenge,
        dailyDateKey: this.config.dailyDateKey,
      };
      for (const w of this.worms) {
        if (w.alive && w.hp > 0) w.animState = 'victory';
      }
      this.bannerText = this.matchSummary.isDraw
        ? '¡EMPATE EXPLOSIVO!'
        : `¡VICTORIA DE ${this.matchSummary.winnerTeamName?.toUpperCase()}!`;
      this.bannerColor = this.matchSummary.winnerColor ?? '#FACC15';
      this.emitEvent({ type: 'victory' });
    }

    this.emitHudSnapshot(true);
  }

  private maybeTriggerMissTaunt(activeWorm: WormEntity | undefined): void {
    if (!this.turnActionFired || this.turnDamageDealt > 0 || this.config.demoMode) return;
    this.turnActionFired = false;
    if (!activeWorm) return;
    // Nearest surviving rival mocks the missed shot!
    let nearest: WormEntity | null = null;
    let bestD2 = Infinity;
    for (const w of this.worms) {
      if (!w.alive || w.hp <= 0 || w.teamId === activeWorm.teamId) continue;
      const d2 = (w.x - activeWorm.x) ** 2 + (w.y - activeWorm.y) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        nearest = w;
      }
    }
    if (nearest) {
      this.spawnSpeechBubble(nearest, this.dialogueRng.pick(MISSED_SHOT_QUIPS), 2.1);
      this.emitEvent({ type: 'miss_shot', x: activeWorm.x, y: activeWorm.y, wormId: activeWorm.id });
      if (activeWorm.alive && activeWorm.hp > 0 && this.dialogueRng.chance(0.55)) {
        this.scheduleSpeechReply(activeWorm.id, this.dialogueRng.pick(MISS_RETORT_REPLIES), 1.35, 2.1);
      }
    }
  }

  private scheduleSpeechReply(
    wormId: string,
    text: string,
    delay: number,
    duration: number = 2.3,
    color?: string,
  ): void {
    // Keep at most one pending reply per worm so bubbles never stack awkwardly
    this.pendingSpeechReplies = this.pendingSpeechReplies.filter((r) => r.wormId !== wormId);
    this.pendingSpeechReplies.push({ wormId, text, delay, duration, color });
  }

  private spawnSpeechBubble(
    worm: WormEntity,
    text: string,
    duration: number = 2.4,
    color?: string,
  ): void {
    const team = this.teamById.get(worm.teamId);
    // Keep speech bubbles readable a bit longer so players enjoy every line
    const finalDur = duration + 1.65;
    this.speechBubbles = this.speechBubbles.filter((b) => b.wormId !== worm.id);
    this.speechBubbles.push({
      id: this.nextId('bubble'),
      wormId: worm.id,
      ownerPlayerId: worm.ownerPlayerId,
      x: worm.x,
      y: worm.y,
      prevX: worm.x,
      prevY: worm.y,
      text,
      color: color ?? team?.color ?? '#FACC15',
      life: finalDur,
      maxLife: finalDur,
    });
    this.emitEvent({
      type: 'speech_bubble',
      x: worm.x,
      y: worm.y,
      text,
      wormId: worm.id,
    });
  }

  private hasPendingKOs(): boolean {
    this.enforceTutorialHpFloor();
    if (this.activeDyingWormId !== null) return true;
    return this.worms.some((w) => w.alive && w.hp <= 0);
  }

  private startNextPendingKO(): void {
    this.enforceTutorialHpFloor();
    if (this.activeDyingWormId !== null) return;
    const next = this.worms.find((w) => w.alive && w.hp <= 0 && w.dyingPhase !== 'countdown');
    if (!next) return;

    next.dyingPhase = 'countdown';
    next.dyingTimer = this.config.demoMode ? 0.35 : 0.9;
    next.dyingKillerTeamId =
      next.lastDamagedByTeamId && next.lastDamagedByTeamId !== next.teamId
        ? next.lastDamagedByTeamId
        : undefined;
    next.vx = 0;
    next.vy = 0;
    next.isCharging = false;
    next.rope.active = false;
    next.dig.active = false;
    this.activeDyingWormId = next.id;

    this.camera.follow(next.x, next.y, true);
    if (!this.config.demoMode) {
      this.spawnSpeechBubble(next, this.dialogueRng.pick(LAST_WORDS_QUIPS), 1.4, '#EF4444');
    }
    this.emitEvent({
      type: 'ko_countdown',
      x: next.x,
      y: next.y,
      wormId: next.id,
      skinId: next.skinId,
    });
  }

  private updateDyingSequence(dt: number): void {
    if (this.activeDyingWormId === null) {
      if (this.turnMachine.phase === 'DAMAGE_RESOLUTION') {
        this.startNextPendingKO();
      }
      return;
    }

    const dying = this.worms.find((w) => w.id === this.activeDyingWormId);
    if (!dying || !dying.alive) {
      this.activeDyingWormId = null;
      if (this.turnMachine.phase === 'DAMAGE_RESOLUTION') {
        this.startNextPendingKO();
      }
      return;
    }

    dying.dyingTimer = (dying.dyingTimer ?? 0) - dt;
    this.camera.follow(dying.x, dying.y, false);

    if (dying.dyingTimer <= 0) {
      const killer = dying.dyingKillerTeamId;
      this.activeDyingWormId = null;
      this.killWormOnLand(dying, killer);
      if (this.turnMachine.phase === 'DAMAGE_RESOLUTION') {
        this.startNextPendingKO();
      }
    }
  }

  private forceClearStalledActions(): void {
    for (const p of this.projectiles) p.alive = false;
    this.projectiles = [];
    this.pendingLightnings = [];
    this.hyperBeam = null;
    for (const w of this.worms) {
      w.dig.active = false;
      w.rope.active = false;
    }
  }

  private flushPendingZeroHpKOs(): void {
    this.enforceTutorialHpFloor();
    if (this.activeDyingWormId !== null) {
      const dying = this.worms.find((w) => w.id === this.activeDyingWormId);
      this.activeDyingWormId = null;
      if (dying && dying.alive && dying.hp <= 0) {
        const killer =
          dying.dyingKillerTeamId ??
          (dying.lastDamagedByTeamId && dying.lastDamagedByTeamId !== dying.teamId
            ? dying.lastDamagedByTeamId
            : undefined);
        this.killWormOnLand(dying, killer);
      }
    }
    for (const w of this.worms) {
      if (w.alive && w.hp <= 0) {
        const killer =
          w.dyingKillerTeamId ??
          (w.lastDamagedByTeamId && w.lastDamagedByTeamId !== w.teamId
            ? w.lastDamagedByTeamId
            : undefined);
        this.killWormOnLand(w, killer);
      }
    }
  }

  private processPendingZeroHpKOs(): void {
    this.startNextPendingKO();
  }

  private rotateToNextAliveTeamAndWorm(): void {
    if (this.teams.length === 0) return;
    if (this.config.tutorial) {
      // Tutorial: the training dummy never plays, every turn goes back to the player
      this.activeTeamIndex = this.getTutorialHumanTeamIndex();
      this.selectNextWormForActiveTeam();
      return;
    }
    for (let i = 1; i <= this.teams.length; i++) {
      const idx = (this.activeTeamIndex + i) % this.teams.length;
      const team = this.teams[idx];
      const aliveIds = team.wormIds.filter((id) =>
        this.worms.some((w) => w.id === id && w.alive && w.hp > 0),
      );
      if (aliveIds.length > 0) {
        this.activeTeamIndex = idx;
        this.selectNextWormForActiveTeam();
        return;
      }
    }
  }

  private selectNextWormForActiveTeam(): void {
    const team = this.getActiveTeam();
    if (!team) return;
    const count = team.wormIds.length;
    for (let i = 0; i < count; i++) {
      const idx = (team.nextWormIndex + i) % count;
      const wormId = team.wormIds[idx];
      const w = this.worms.find((x) => x.id === wormId && x.alive && x.hp > 0);
      if (w) {
        this.activeWormId = w.id;
        this.activeWormCache = w;
        team.nextWormIndex = (idx + 1) % count;
        return;
      }
    }
  }

  private ensureValidSelectedWeapon(team: TeamState): void {
    const cur = getWeaponById(team.selectedWeapon);
    const scheme = getSchemeById(this.config.scheme);
    if (
      (scheme.unlockAllTurn1 || cur.unlockTurn <= Math.max(1, team.turnsTaken)) &&
      WeaponExecutor.hasAmmo(team, cur.id)
    ) {
      return;
    }
    team.selectedWeapon = 'flamethrower';
  }

  // ==================== CONTROLS ====================

  private processWormControls(
    worm: WormEntity,
    team: TeamState,
    input: InputState,
    dt: number,
  ): void {
    const phase = this.turnMachine.phase;

    if (phase === 'ACTION_ACTIVE') {
      if (input.fireJustPressed) {
        if (worm.dig.active) {
          worm.dig.active = false;
          return;
        }
        const voltorb = this.projectiles.find(
          (p) => p.alive && p.kind === 'voltorb' && p.ownerWormId === worm.id,
        );
        if (voltorb) {
          this.detonateProjectile(voltorb);
          return;
        }
      }
      return;
    }

    if (worm.rope.active) {
      if (input.fireJustPressed && !worm.rope.shooting) {
        worm.rope.active = false;
        worm.vy = Math.min(worm.vy - 120, -210);
        worm.vx += worm.facing * 55;
        this.emitEvent({ type: 'jump', x: worm.x, y: worm.y });
      }
      return;
    }

    if (phase === 'CHARGING') {
      if (input.cancelCharge) {
        worm.isCharging = false;
        worm.chargeRatio = 0;
        this.turnMachine.cancelChargingToControl();
        return;
      }
      worm.isCharging = true;
      worm.chargeRatio = Math.min(1, worm.chargeRatio + dt * 0.92);
      if (
        input.fireJustReleased ||
        !input.fireHeld ||
        worm.chargeRatio >= 1.0 ||
        this.turnMachine.turnTimer <= 0
      ) {
        const clientPower =
          typeof input.firePower === 'number' && Number.isFinite(input.firePower)
            ? Math.max(0.15, Math.min(1, input.firePower))
            : null;
        const power = clientPower ?? Math.max(0.15, worm.chargeRatio);
        worm.isCharging = false;
        worm.chargeRatio = 0;
        this.weaponExecutor.fireChargedWeapon(this.getWeaponHost(), worm, team, power);
      }
      return;
    }

    // Targeted weapons (Trueno / Teletransporte): allow walking/jumping with A/D/Enter/Q/E/Backspace,
    // while W/S move target vertically (or mouse clicks anywhere), and ONLY Space confirms keyboard reticle!
    const activeWeapon = getWeaponById(team.selectedWeapon);
    const isTargetedHuman =
      phase === 'PLAYER_CONTROL' &&
      !this.isActiveWormAI() &&
      activeWeapon.requiresTargetClick;

    if (isTargetedHuman) {
      const moveY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      if (moveY !== 0) {
        this.usingKeyboardTarget = true;
        this.targetCursorY = Math.max(
          40,
          Math.min(this.waterLevel - 24, this.targetCursorY + moveY * 360 * dt),
        );
        this.camera.follow(this.targetCursorX, this.targetCursorY, true);
      }
      if (input.fireJustPressed) {
        if (this.usingKeyboardTarget) {
          this.handleMapClick(this.targetCursorX, this.targetCursorY, false);
        } else {
          this.emitFloatingText(
            worm.x,
            worm.y - 34,
            'Haz clic en el mapa para lanzar',
            '#FACC15',
            0.9,
          );
        }
        return;
      }
    }

    const normalizeStats = Boolean(this.config.normalizeStats);
    const speedMult = computeWormWalkSpeedMult(worm, this.surfaceZones, normalizeStats);
    const jumpMult = computeWormJumpMult(worm, normalizeStats);

    let moved = false;
    if (worm.grounded && Math.abs(worm.vx) < 25) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (moveDir !== 0) {
        const res = applyWormWalkStep({
          worm,
          moveDir: moveDir as -1 | 1,
          dt,
          terrain: this.terrain,
          surfaceZones: this.surfaceZones,
          normalizeStats,
          consumeStamina: true,
        });
        if (res.moved) {
          moved = true;
          if (!this.isActiveWormAI()) {
            this.stats.humanMovedThisMatch = true;
          }
          if (this.elapsedTime - this.lastFootstepAt >= 0.18) {
            this.lastFootstepAt = this.elapsedTime;
            const mat = this.terrain.get(Math.round(worm.x), Math.round(worm.y + WORM_HALF_H + 2));
            this.emitEvent({ type: 'footstep', x: worm.x, y: worm.y + WORM_HALF_H, material: mat });
          }
          this.camera.follow(worm.x, worm.y, true);
        }
      }

      if (input.jumpForward && worm.stamina >= 10) {
        worm.stamina = Math.max(0, worm.stamina - 16);
        worm.grounded = false;
        worm.vx = worm.facing * 155 * speedMult;
        worm.vy = -275 * jumpMult;
        if (!this.isActiveWormAI()) this.stats.humanMovedThisMatch = true;
        this.emitEvent({ type: 'jump', x: worm.x, y: worm.y });
        this.camera.follow(worm.x, worm.y, true);
      } else if (input.jumpBack && worm.stamina >= 10) {
        worm.stamina = Math.max(0, worm.stamina - 16);
        worm.grounded = false;
        worm.vx = -worm.facing * 75 * speedMult;
        worm.vy = -370 * jumpMult;
        if (!this.isActiveWormAI()) this.stats.humanMovedThisMatch = true;
        this.emitEvent({ type: 'jump', x: worm.x, y: worm.y });
        this.camera.follow(worm.x, worm.y, true);
      }
    }

    if (isTargetedHuman) {
      worm.animState = moved ? 'walk' : worm.grounded ? 'aim' : 'flying';
      return;
    }

    if (phase === 'RETREAT') {
      worm.animState = moved ? 'walk' : worm.grounded ? 'idle' : 'flying';
      return;
    }

    const aimSpeed = 1.65;
    if (input.up) {
      worm.aimAngle = Math.min(Math.PI * 0.48, worm.aimAngle + aimSpeed * dt);
    }
    if (input.down) {
      worm.aimAngle = Math.max(-Math.PI * 0.48, worm.aimAngle - aimSpeed * dt);
    }
    // Sandstorm adds gentle aim tremor to non-Rock worms!
    const weatherDef = getWeatherById(this.weather);
    if (weatherDef.aimJitter > 0 && worm.type !== 'rock') {
      const sway = Math.sin(this.elapsedTime * 7.5) * weatherDef.aimJitter * dt * 2.4;
      worm.aimAngle = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, worm.aimAngle + sway));
    }

    worm.animState = moved ? 'walk' : worm.grounded ? 'aim' : 'flying';

    if (input.fireJustPressed) {
      if (!WeaponExecutor.hasAmmo(team, activeWeapon.id)) {
        this.ensureValidSelectedWeapon(team);
        this.emitHudSnapshot();
        return;
      }
      if (activeWeapon.chargeable) {
        worm.isCharging = true;
        worm.chargeRatio = 0.08;
        this.turnMachine.beginCharging();
      } else {
        this.weaponExecutor.fireInstantWeapon(this.getWeaponHost(), worm, team);
      }
    }
  }

  // ==================== ENTITY UPDATES ====================

  private updateProjectiles(dt: number): void {
    const biome = getBiomeById(this.config.biome);

    for (const proj of this.projectiles) {
      if (!proj.alive) continue;
      proj.prevX = proj.x;
      proj.prevY = proj.y;
      const outcome = Physics.stepProjectile(
        proj,
        dt,
        this.wind,
        this.waterLevel,
        this.terrain,
        this.worms,
        {
          wind: this.wind,
          weather: this.weather,
          surfaceZones: this.surfaceZones,
        },
      );

      if (outcome.holyChoirStarted) {
        this.emitEvent({ type: 'holy_choir', x: proj.x, y: proj.y });
        this.emitFloatingText(proj.x, proj.y - 26, '♪ ¡ALELUYA! ♪', '#FDE047', 1.25);
      }

      if (outcome.bounced) {
        proj.bounces = (proj.bounces ?? 0) + 1;
        this.emitEvent({ type: 'bounce', x: proj.x, y: proj.y, weaponId: proj.weaponId });
      }

      if (outcome.drowned) {
        proj.alive = false;
        if (proj.y >= this.waterLevel) {
          this.emitEvent({
            type: 'splash',
            x: proj.x,
            y: this.waterLevel,
            isLava: biome.isLavaLike,
          });
        }
        continue;
      }

      if (outcome.exploded) {
        this.detonateProjectile(proj);
      }
    }

    this.projectiles = this.projectiles.filter((p) => p.alive);
  }

  private detonateProjectile(proj: ProjectileEntity): void {
    if (!proj.alive) return;
    proj.alive = false;

    const attacker = this.worms.find((w) => w.id === proj.ownerWormId);
    const dmgBefore = this.turnDamageDealt;
    this.triggerExplosion({
      cx: proj.x,
      cy: proj.y,
      blastRadius: proj.blastRadius,
      baseDamage: proj.baseDamage,
      weaponKnockback: proj.knockback,
      attackType: proj.type,
      weaponId: proj.weaponId,
      attacker,
      attackerTeamId: proj.ownerTeamId,
      destroysTerrain: proj.destroysTerrain,
      statusEffect: proj.statusEffect,
    });
    // Award Skillshot XP & callouts if this projectile damaged an enemy!
    if (this.turnDamageDealt > dmgBefore && !this.config.demoMode) {
      if (proj.perfectShot) {
        const perf = this.skillshots.recordPerfectShot();
        if (perf) {
          this.emitEvent({ type: 'skillshot', x: proj.x, y: proj.y, text: perf.labelEs, color: perf.color, value: perf.xpBonus });
        }
      }
      const dist =
        proj.originX !== undefined && proj.originY !== undefined
          ? Math.hypot(proj.x - proj.originX, proj.y - proj.originY)
          : 0;
      const awards = this.skillshots.recordImpactShot(dist, proj.bounces ?? 0);
      for (let ai = 0; ai < awards.length; ai++) {
        const aw = awards[ai];
        this.emitFloatingText(proj.x, proj.y - 54 - ai * 24, aw.labelEs, aw.color, 1.18);
        this.pushLog(aw.labelEs);
        this.emitEvent({ type: 'skillshot', x: proj.x, y: proj.y, text: aw.labelEs, color: aw.color, value: aw.xpBonus });
      }
    }

    if (proj.kind === 'cluster_parent') {
      const def = getWeaponById('draco_meteor');
      const count = def.clusterCount ?? 5;
      for (let i = 0; i < count; i++) {
        const spread = -0.85 + (i / (count - 1)) * 1.7;
        const speed = 260 + this.rng.range(-25, 45);
        const child: ProjectileEntity = {
          id: this.nextId('meteor'),
          weaponId: 'draco_meteor',
          kind: 'cluster_child',
          ownerWormId: proj.ownerWormId,
          ownerTeamId: proj.ownerTeamId,
          type: 'dragon',
          x: proj.x,
          y: proj.y - 6,
          vx: Math.sin(spread) * speed,
          vy: -Math.cos(spread) * speed - 90,
          radius: 5,
          age: 0,
          fuse: 0,
          restitution: 0,
          affectedByWind: 0.25,
          gravityScale: 1.0,
          baseDamage: def.clusterDamage ?? 16,
          blastRadius: def.clusterRadius ?? 26,
          knockback: 0.85,
          destroysTerrain: true,
          stuck: false,
          pierceRemaining: 0,
          inTerrain: false,
          rotation: 0,
          trailTimer: 0,
          alive: true,
        };
        this.projectiles.push(child);
      }
    }
  }

  private triggerExplosion(params: {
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
  }): void {
    const {
      cx,
      cy,
      blastRadius,
      baseDamage,
      weaponKnockback,
      attackType,
      weaponId,
      attacker,
      attackerTeamId,
      destroysTerrain,
      statusEffect,
      excludeWormIds,
    } = params;

    let dominantMaterial: number | undefined;
    if (destroysTerrain && blastRadius > 0) {
      const rx = Math.round(cx);
      const ry = Math.round(cy);
      const rr = Math.max(1, Math.round(blastRadius));
      const isFire = attackType === 'fire';
      const crater = this.terrain.carveCircle(rx, ry, rr, isFire);
      dominantMaterial = crater.dominantMaterial;
      this.terrainVersion++;
      this.surfaceZones.pruneUnsupportedZones(this.terrain, this.waterLevel);
      this.listeners.onTerrainRegionDirty?.(crater, true);
      this.listeners.onTerrainCarved?.(rx, ry, rr, isFire);
      this.stats.recordTerrainDestroyed(attackerTeamId, crater.pixelsRemoved);
      if (rr >= 20 && crater.pixelsRemoved >= 24) {
        this.spawnDetachedChunksFromBlast(rx, ry, rr);
      }
    }

    const candidates = excludeWormIds
      ? this.worms.filter((w) => !excludeWormIds.has(w.id))
      : this.worms;

    const schemeDef = getSchemeById(this.config.scheme);
    const disableRng = Boolean(this.config.disableRng || schemeDef.disableRng);
    const hits = CombatResolver.resolveExplosion({
      cx,
      cy,
      blastRadius,
      baseDamage,
      weaponKnockback,
      attackType,
      weaponId,
      attacker,
      worms: candidates,
      statusEffect,
      rng: this.rng,
      isExplosion: true,
      weather: this.weather,
      surfaceZones: this.surfaceZones,
      disableRng,
    });

    for (const hit of hits) {
      this.applyHitToWorm(hit, attacker, attackerTeamId, attackType, weaponId === 'mine' ? undefined : weaponId);
    }

    // Hydro Pump water flow pushes nearby worms slightly downhill!
    if (weaponId === 'hydro_pump') {
      for (const w of candidates) {
        if (!w.alive || w.hp <= 0) continue;
        if (Math.hypot(w.x - cx, w.y - cy) <= blastRadius + 55) {
          const slopeDir = Math.sin(w.slopeAngle) >= 0 ? 1 : -1;
          w.vx += slopeDir * 115;
          w.skidding = true;
        }
      }
    }

    // Attack footprints & Elemental Combos!
    if (attackType !== 'neutral_mine' && weaponId !== 'mine') {
      const zoneRadius = weaponId === 'sludge_bomb' ? Math.round(blastRadius * 1.35) : blastRadius;
      const combos = this.surfaceZones.handleAttackImpact({
        cx,
        cy,
        radius: zoneRadius,
        attackType,
        weaponId,
        ownerTeamId: attackerTeamId,
        weather: this.weather,
        biome: this.config.biome,
        worms: this.worms,
      });
      for (const combo of combos) {
        this.combosTriggered += 1;
        this.emitFloatingText(combo.x, combo.y - 44, combo.name, combo.color, 1.35);
        this.pushLog(`${combo.name}: ${combo.description}`);
        this.emitEvent({
          type: 'combo',
          x: combo.x,
          y: combo.y,
          text: combo.name,
          color: combo.color,
          teamId: attackerTeamId,
          value: this.combosTriggered,
        });
        if (attacker && !this.config.demoMode && this.dialogueRng.chance(0.75)) {
          this.spawnSpeechBubble(attacker, this.dialogueRng.pick(COMBO_QUIPS), 1.9);
        }
        // Charge attacker team's Legendary Surge bar on elemental combos (disabled in No-RNG mode)
        if (attackerTeamId && !disableRng && this.config.legendaryEventEnabled !== false) {
          const aTeam = this.teams.find((t) => t.id === attackerTeamId);
          if (aTeam) this.chargeLegendaryBar(aTeam, 22);
        }
        // Execute combo effects (bonus blast, chain shock, or heal)
        if (combo.bonusBlast) {
          const bb = combo.bonusBlast;
          this.triggerExplosion({
            cx: bb.x,
            cy: bb.y,
            blastRadius: bb.radius,
            baseDamage: bb.damage,
            weaponKnockback: bb.knockback,
            attackType: 'neutral_mine',
            weaponId: 'mine',
            attacker,
            attackerTeamId,
            destroysTerrain: true,
          });
        }
        if (combo.shockWormIds && combo.shockWormIds.length > 0) {
          for (const swId of combo.shockWormIds) {
            const sw = this.wormById.get(swId);
            if (!sw || !sw.alive || sw.hp <= 0) continue;
            sw.hp = Math.max(0, sw.hp - 14);
            sw.compensatedReady = false;
            CombatResolver.applyStatus(sw, 'paralyze', attackerTeamId, this.turnMachine.turnCount);
            this.emitFloatingText(sw.x, sw.y - 36, '-14 ⚡Electro', '#FACC15', 1.15);
            if (attackerTeamId) {
              this.stats.recordDamage(attackerTeamId, attacker?.id, sw.teamId, 14, true, attacker?.ownerPlayerId);
            }
          }
        }
        if (combo.healWormIds && combo.healWormIds.length > 0) {
          for (const h of combo.healWormIds) {
            const hw = this.wormById.get(h.wormId);
            if (!hw || !hw.alive || hw.hp <= 0) continue;
            const gained = Math.min(h.amount, hw.maxHp - hw.hp);
            if (gained > 0) {
              hw.hp += gained;
              this.emitFloatingText(hw.x, hw.y - 36, `+${gained} HP 🌱`, '#4ADE80', 1.05);
            }
          }
        }
      }
    }

    // Cavern topography: heavy blasts shake loose a falling stalactite!
    if (
      this.config.topography === 'cavern' &&
      destroysTerrain &&
      blastRadius >= 54 &&
      weaponId !== 'mine' &&
      this.rng.chance(0.45)
    ) {
      this.spawnCavernStalactite(cx + this.rng.range(-120, 120));
    }

    // Physical tombstones get blasted and bounced by nearby explosions!
    for (const w of this.worms) {
      if (!w.alive && !w.drowned && w.tombstoneX !== undefined && w.tombstoneY !== undefined) {
        const tdx = w.tombstoneX - cx;
        const tdy = w.tombstoneY - cy;
        const tdist = Math.hypot(tdx, tdy);
        if (tdist < blastRadius + 32) {
          const factor = Math.max(0.25, 1 - tdist / (blastRadius + 32));
          const nx = tdist > 1 ? tdx / tdist : 0;
          const ny = tdist > 1 ? Math.min(-0.45, tdy / tdist) : -1;
          w.tombstoneVx = (w.tombstoneVx ?? 0) + nx * 240 * factor;
          w.tombstoneVy = (w.tombstoneVy ?? 0) + ny * 260 * factor;
          w.tombstoneGrounded = false;
        }
      }
    }

    for (const crate of this.crates) {
      if (crate.alive && crate.kind === 'mine') {
        if (Math.hypot(crate.x - cx, crate.y - cy) < blastRadius + 24) {
          crate.mineTriggered = true;
          crate.mineFuse = Math.min(crate.mineFuse ?? 0.35, 0.35);
        }
      }
    }

    const intensity = Math.min(22, Math.max(5, blastRadius * 0.22));
    this.camera.triggerShake(intensity, blastRadius >= 80 ? 0.6 : 0.35);
    this.camera.follow(cx, cy);
    this.emitEvent({
      type: 'explosion',
      x: cx,
      y: cy,
      radius: blastRadius,
      weaponId: weaponId === 'mine' ? undefined : weaponId,
      attackType: attackType === 'neutral_mine' ? undefined : attackType,
      intensity,
      material: dominantMaterial,
    });

    // If an explosion (e.g. a mine) kills a worm outside ACTION_ACTIVE, finalize its KO cleanly
    if (
      this.turnMachine.phase !== 'ACTION_ACTIVE' &&
      this.turnMachine.phase !== 'SETTLING' &&
      this.turnMachine.phase !== 'DAMAGE_RESOLUTION'
    ) {
      this.processPendingZeroHpKOs();
      const active = this.getActiveWorm();
      if (!active || !active.alive || active.hp <= 0) {
        this.turnMachine.notifyActiveWormLost();
      }
    }
  }

  private applyHitToWorm(
    hit: BlastHitResult,
    attacker: WormEntity | undefined,
    attackerTeamId: string | undefined,
    attackType?: ProjectileEntity['type'] | 'neutral_mine',
    weaponId?: WeaponId,
  ): void {
    const target = this.worms.find((w) => w.id === hit.wormId);
    if (!target || !target.alive || target.hp <= 0) return;

    // Protect defensive shield absorbs the incoming hit cleanly!
    if (target.shieldActive && hit.damage > 0) {
      target.shieldActive = false;
      target.hurtTimer = 0.2;
      this.emitFloatingText(target.x, target.y - 34, '🛡️ ¡BLOQUEADO!', '#38BDF8', 1.2);
      this.pushLog(`🛡️ ¡La Protección de ${target.name} bloqueó el golpe!`);
      this.emitEvent({ type: 'shield_block', x: target.x, y: target.y, wormId: target.id });
      return;
    }

    const prevHp = target.hp;
    let focusSashSaved = false;
    if (
      prevHp > 1 &&
      prevHp - hit.damage <= 0 &&
      target.heldItem === 'focus_sash' &&
      !target.heldItemUsed
    ) {
      target.hp = 1;
      target.heldItemUsed = true;
      focusSashSaved = true;
      this.stats.focusSashSaves++;
    } else {
      target.hp = Math.max(this.isTutorialProtected(target) ? 1 : 0, target.hp - hit.damage);
    }
    target.compensatedReady = false;
    // Tutorial: the shielded training dummy takes the hit but never gets launched off the map
    const pinned = this.isTutorialProtected(target) && target.teamId !== this.getTutorialHumanTeamId();
    target.vx += pinned ? 0 : hit.knockbackVx;
    target.vy += pinned ? 0 : hit.knockbackVy;
    target.grounded = false;
    target.tumbling = Math.hypot(target.vx, target.vy) > 155;
    target.skidding = false;
    target.hurtTimer = 0.5;
    target.animState = 'flying';
    if (hit.damage > 0) {
      target.recentDamageTaken = (target.recentDamageTaken ?? 0) + hit.damage;
      target.recentDamageTimer = 1.9;
    }
    this.turnDamageDealt += hit.damage;

    // Rocky Helmet reflection damage back to close attacker
    if (
      hit.reflectedDamage &&
      hit.reflectedDamage > 0 &&
      attacker &&
      attacker.alive &&
      attacker.hp > 0 &&
      attacker.id !== target.id
    ) {
      attacker.hp = Math.max(this.isTutorialProtected(attacker) ? 1 : 0, attacker.hp - hit.reflectedDamage);
      this.emitFloatingText(attacker.x, attacker.y - 44, `-${hit.reflectedDamage} Casco`, '#F59E0B', 0.95);
    }

    // Hitstop micro-freeze (65-75ms on heavy/super-effective/lethal hits for tactile impact!)
    if (!this.config.demoMode) {
      const stopDur =
        target.hp <= 0 || hit.effectivenessCategory === 'super' || hit.damage >= 34
          ? 0.072
          : hit.damage >= 18
            ? 0.032
            : 0;
      if (stopDur > this.hitstopTimer) this.hitstopTimer = stopDur;
    }

    if (focusSashSaved) {
      this.emitFloatingText(target.x, target.y - 54, '🎗️ ¡Banda Focus (1 HP)!', '#F43F5E', 1.2);
      this.pushLog(`¡${target.name} aguantó con 1 HP gracias a su Banda Focus!`);
      this.emitEvent({ type: 'item_trigger', x: target.x, y: target.y, wormId: target.id, text: 'focus_sash' });
    }

    if (attackerTeamId && attackerTeamId !== target.teamId) {
      target.lastDamagedByTeamId = attackerTeamId;
      target.lastDamagedByWormId = attacker?.id;
      target.lastDamagedAt = this.elapsedTime;

      // Grudge / Rencor: hitting the same enemy twice unlocks vendetta bonus!
      if (attacker && attacker.id !== target.id) {
        if (!target.hitByWormCounts) target.hitByWormCounts = {};
        const count = (target.hitByWormCounts[attacker.id] ?? 0) + 1;
        target.hitByWormCounts[attacker.id] = count;
        if (count >= 2 && target.grudgeTargetWormId !== attacker.id && target.hp > 0) {
          target.grudgeTargetWormId = attacker.id;
          this.emitFloatingText(target.x, target.y - 68, '💢 ¡RENCOR!', '#EF4444', 1.15);
          this.pushLog(`💢 ¡${target.name} le guarda Rencor a ${attacker.name} (+18% daño)!`);
          this.emitEvent({ type: 'grudge', x: target.x, y: target.y, wormId: target.id });
          if (!this.config.demoMode) {
            this.spawnSpeechBubble(target, this.dialogueRng.pick(GRUDGE_TRIGGER_QUIPS), 2.1);
          }
        }
      }

      // Evolution Bar (⭐) & Team Legendary Bar charge!
      if (attacker && attacker.alive) {
        const evoGain = Math.round(hit.damage * 1.15) + (target.hp <= 0 ? 25 : 0);
        this.grantEvolutionCharge(attacker, evoGain);
      }
      const isNoRng = Boolean(this.config.disableRng || getSchemeById(this.config.scheme).disableRng);
      if (!isNoRng && this.config.legendaryEventEnabled !== false) {
        const aTeam = this.teams.find((t) => t.id === attackerTeamId);
        if (aTeam) {
          this.chargeLegendaryBar(aTeam, Math.round(hit.damage * 0.48) + (target.hp <= 0 ? 18 : 0));
        }
      }
    }

    // Speech bubbles + humorous ticker on impacts!
    if (!this.config.demoMode) {
      const isFriendlyFire = Boolean(
        attacker && attackerTeamId === target.teamId && attacker.id !== target.id,
      );
      const launchSpd = Math.hypot(target.vx, target.vy);
      if (isFriendlyFire) {
        this.spawnSpeechBubble(target, this.dialogueRng.pick(FRIENDLY_FIRE_QUIPS), 2.1);
        this.emitEvent({ type: 'friendly_fire', x: target.x, y: target.y, wormId: target.id });
        this.pushLog(
          formatTemplate(this.dialogueRng.pick(TICKER_FRIENDLY_TEMPLATES), {
            attacker: attacker!.name,
            victim: target.name,
          }),
        );
      } else if (launchSpd > 330 && target.hp > 0) {
        this.spawnSpeechBubble(target, this.dialogueRng.pick(FLYING_PANIC_QUIPS), 1.9);
      } else if (target.hp > 0 && hit.damage >= 14) {
        this.spawnSpeechBubble(target, this.dialogueRng.pick(HURT_QUIPS), 1.9);
      }
      if (hit.effectivenessCategory === 'super') {
        this.pushLog(
          formatTemplate(this.dialogueRng.pick(TICKER_SUPER_EFFECTIVE_TEMPLATES), {
            attacker: attacker?.name ?? 'Ataque',
            victim: target.name,
            dmg: hit.damage,
          }),
        );
      }
    }

    // Dramatic Kill-Cam Slow-Mo: 1.1s on final match-winning KO, 0.45s on super-effective KO!
    const isLethalHit = prevHp > 0 && target.hp <= 0;
    const remainingEnemies = isLethalHit
      ? this.worms.filter((w) => w.alive && w.hp > 0 && w.teamId !== attackerTeamId).length
      : -1;
    if (!this.config.demoMode && isLethalHit) {
      if (remainingEnemies === 0 || hit.effectivenessCategory === 'super') {
        if (this.killCamTimer <= 0) {
          this.killCamPrevZoom = this.camera.targetZoom;
        }
        this.killCamTimer = remainingEnemies === 0 ? 1.1 : 0.45;
        this.camera.targetZoom = Math.min(
          this.camera.maxZoom,
          this.killCamPrevZoom + (remainingEnemies === 0 ? 0.24 : 0.16) * this.camera.viewScale,
        );
        this.camera.follow(target.x, target.y, true);
        this.emitEvent({ type: 'kill_cam', x: target.x, y: target.y, wormId: target.id });
      }
    }

    const effectiveWeapon = weaponId ?? this.lastFiredWeaponId;
    if (hit.damage > 0) {
      const aTeam = attackerTeamId ? this.teamById.get(attackerTeamId) : undefined;
      const vTeam = this.teamById.get(target.teamId);
      const wDef = getWeaponById(effectiveWeapon);
      this.combatLog.unshift({
        id: this.combatLogSeq++,
        turn: this.turnMachine.turnCount,
        round: this.turnMachine.roundCount,
        attackerName: attacker?.name ?? 'Entorno',
        attackerColor: aTeam?.color ?? '#94A3B8',
        victimName: target.name,
        victimColor: vTeam?.color ?? '#94A3B8',
        weaponName: wDef?.name ?? 'Impacto',
        damage: hit.damage,
        effectiveness: hit.effectivenessCategory,
        ko: isLethalHit,
      });
      if (this.combatLog.length > 40) this.combatLog.pop();
    }
    if (isLethalHit && attackerTeamId && attackerTeamId !== target.teamId && !this.config.demoMode) {
      const multiKo = this.skillshots.recordEnemyKo();
      if (multiKo) {
        this.emitFloatingText(target.x, target.y - 64, multiKo.labelEs, multiKo.color, 1.28);
        this.pushLog(multiKo.labelEs);
        this.emitEvent({ type: 'skillshot', x: target.x, y: target.y, text: multiKo.labelEs, color: multiKo.color, value: multiKo.xpBonus });
      }
    }
    this.stats.recordDamage(
      attackerTeamId,
      attacker?.id,
      target.teamId,
      hit.damage,
      hit.effectivenessCategory === 'super',
      attacker?.ownerPlayerId,
      effectiveWeapon,
    );
    if (attacker && attackerTeamId !== target.teamId && hit.damage > 0) {
      const aTeam = this.teamById.get(attacker.teamId);
      this.stats.recordShotHighlight(
        {
          wormName: attacker.name,
          skinId: attacker.skinId,
          teamColor: aTeam?.color ?? '#FACC15',
          weaponId: effectiveWeapon,
          damage: hit.damage,
          kills: isLethalHit ? 1 : 0,
          turn: this.turnMachine.turnCount,
          x: attacker.x,
          y: attacker.y,
          aimAngle: attacker.aimAngle,
          facing: attacker.facing,
          power: this.lastFiredPower,
        },
        isLethalHit && remainingEnemies === 0,
      );
    }

    const typeColor =
      attackType && attackType !== 'neutral_mine'
        ? TYPE_META[attackType]?.color
        : undefined;
    const dmgColor =
      hit.effectivenessCategory === 'super'
        ? '#FACC15'
        : hit.effectivenessCategory === 'weak' || hit.effectivenessCategory === 'immune'
          ? '#94A3B8'
          : typeColor ?? '#FFFFFF';
    this.emitFloatingText(
      target.x,
      target.y - 24,
      `-${hit.damage}`,
      dmgColor,
      hit.effectivenessCategory === 'super' ? 1.4 : 1.12,
    );

    if (hit.grudgeTriggered) {
      this.emitFloatingText(target.x, target.y - 76, '💢 ¡VENGANZA!', '#EF4444', 1.0);
    }
    if (hit.tombstoneCover) {
      this.emitFloatingText(target.x, target.y - 72, '🪦 Cobertura', '#CBD5E1', 0.85);
    } else if (hit.bushCover) {
      this.emitFloatingText(target.x, target.y - 72, '🌿 Cobertura', '#4ADE80', 0.85);
    }

    if (hit.effectivenessLabel) {
      this.emitFloatingText(
        target.x,
        target.y - 44,
        hit.effectivenessLabel,
        hit.effectivenessCategory === 'super' ? '#FDE047' : '#CBD5E1',
        hit.effectivenessCategory === 'super' ? 1.18 : 0.92,
      );
    } else if (hit.effectivenessCategory === 'super') {
      this.emitFloatingText(target.x, target.y - 44, '⚡ ¡SÚPER EFICAZ! ×2', '#4ADE80', 1.22);
    } else if (hit.effectivenessCategory === 'weak') {
      this.emitFloatingText(target.x, target.y - 44, '↓ Poco eficaz ×0.5', '#94A3B8', 0.92);
    } else if (hit.effectivenessCategory === 'immune') {
      this.emitFloatingText(target.x, target.y - 44, '🚫 ¡INMUNE!', '#E2E8F0', 1.1);
    }

    if (hit.passiveTriggered) {
      this.emitFloatingText(target.x, target.y - 60, hit.passiveTriggered, '#38BDF8', 0.85);
    }

    if (hit.appliedStatus) {
      CombatResolver.applyStatus(
        target,
        hit.appliedStatus,
        attackerTeamId,
        this.turnMachine.turnCount,
      );
      const stLabel =
        hit.appliedStatus === 'burn'
          ? '¡QUEMADO!'
          : hit.appliedStatus === 'poison'
            ? '¡ENVENENADO!'
            : '¡PARALIZADO!';
      const stColor =
        hit.appliedStatus === 'burn'
          ? '#FB923C'
          : hit.appliedStatus === 'poison'
            ? '#C084FC'
            : '#FACC15';
      this.emitFloatingText(target.x, target.y - 54, stLabel, stColor, 0.95);
      this.emitEvent({
        type: 'status_apply',
        statusKind: hit.appliedStatus,
        x: target.x,
        y: target.y,
        wormId: target.id,
      });
    }

    this.emitEvent({
      type: 'damage',
      x: target.x,
      y: target.y,
      value: hit.damage,
      wormId: target.id,
      skinId: target.skinId,
      effectiveness: hit.effectivenessCategory,
    });
  }

  private updateWorms(dt: number): void {
    const activeWorm = this.getActiveWorm();

    for (const worm of this.worms) {
      // Full physical tombstones (accelerated gravity, bounce, slope tilt, knockback & splash)!
      if (!worm.alive && !worm.drowned && worm.tombstoneX !== undefined && worm.tombstoneY !== undefined) {
        const tombOut = Physics.stepTombstone(worm, dt, this.waterLevel, this.terrain);
        if (tombOut.bounced) {
          this.emitEvent({ type: 'bounce', x: worm.tombstoneX, y: worm.tombstoneY });
        }
        if (tombOut.drowned) {
          worm.drowned = true;
          const biome = getBiomeById(this.config.biome);
          this.emitEvent({
            type: 'splash',
            x: worm.tombstoneX,
            y: this.waterLevel,
            isLava: biome.isLavaLike,
            intensity: 0.75,
          });
        }
        continue;
      }

      if (!worm.alive) continue;
      if (worm.hurtTimer > 0) worm.hurtTimer = Math.max(0, worm.hurtTimer - dt);
      // Smooth HP drain trail & cumulative recent damage popup timer
      if (worm.displayHp === undefined) {
        worm.displayHp = worm.hp;
      } else if (worm.displayHp > worm.hp) {
        worm.displayHp = Math.max(worm.hp, worm.displayHp - Math.max(24, (worm.displayHp - worm.hp) * 3.5) * dt);
      } else if (worm.displayHp < worm.hp) {
        worm.displayHp = Math.min(worm.hp, worm.displayHp + 60 * dt);
      }
      if (worm.recentDamageTimer && worm.recentDamageTimer > 0) {
        worm.recentDamageTimer = Math.max(0, worm.recentDamageTimer - dt);
        if (worm.recentDamageTimer <= 0) {
          worm.recentDamageTaken = 0;
        }
      }

      const isActive = worm.id === activeWorm?.id;
      const ropeControls =
        isActive && worm.rope.active
          ? {
              left: this.input.left,
              right: this.input.right,
              up: this.input.up,
              down: this.input.down,
            }
          : undefined;

      if (worm.dig.active) continue;

      const outcome = Physics.stepWorm(
        worm,
        dt,
        this.waterLevel,
        this.terrain,
        ropeControls,
        true,
        {
          wind: this.wind,
          weather: this.weather,
          surfaceZones: this.surfaceZones,
        },
      );

      if (outcome.balloonSaved) {
        this.emitFloatingText(worm.x, worm.y - 34, '🎈 ¡Globo te salvó!', '#EC4899', 1.2);
        this.pushLog(`🎈 ¡El Globo de ${worm.name} le salvó de ahogarse!`);
        this.emitEvent({
          type: 'item_trigger',
          x: worm.x,
          y: worm.y,
          wormId: worm.id,
          text: 'air_balloon',
        });
      }

      if (outcome.ropeAttached) {
        this.emitEvent({
          type: 'vine_attach',
          x: worm.rope.anchorX,
          y: worm.rope.anchorY,
        });
      }

      if (outcome.bounced) {
        this.emitEvent({ type: 'worm_bounce', x: worm.x, y: worm.y + WORM_HALF_H });
      }
      if (outcome.skidding) {
        this.emitEvent({ type: 'worm_skid', x: worm.x, y: worm.y + WORM_HALF_H });
      }

      if (outcome.landedImpactVy > 0 && !this.config.tutorial) {
        const fallDmg = CombatResolver.computeFallDamage(
          worm,
          outcome.landedImpactVy,
        );
        if (fallDmg > 0) {
          worm.hp = Math.max(0, worm.hp - fallDmg);
          worm.compensatedReady = false;
          // Attribute fall damage to whoever knocked this worm within the last 8s
          const recentAttacker =
            worm.lastDamagedByTeamId &&
            worm.lastDamagedAt !== undefined &&
            this.elapsedTime - worm.lastDamagedAt <= 8.0
              ? worm.lastDamagedByTeamId
              : undefined;
          if (recentAttacker) {
            const recentWorm = worm.lastDamagedByWormId
              ? this.wormById.get(worm.lastDamagedByWormId)
              : undefined;
            this.stats.recordDamage(
              recentAttacker,
              worm.lastDamagedByWormId,
              worm.teamId,
              fallDmg,
              false,
              recentWorm?.ownerPlayerId,
            );
          }
          this.emitFloatingText(worm.x, worm.y - 26, `-${fallDmg} Caída`, '#F87171', 1.0);
          // Fix critical softlock: handle 0 HP fall deaths during BOTH PLAYER_CONTROL AND CHARGING (and RETREAT)!
          const phase = this.turnMachine.phase;
          if (worm.hp <= 0) {
            worm.isCharging = false;
            worm.chargeRatio = 0;
            if (isActive && (phase === 'PLAYER_CONTROL' || phase === 'CHARGING' || phase === 'RETREAT')) {
              this.turnMachine.notifyActiveWormLost();
            } else if (phase === 'PLAYER_CONTROL' || phase === 'CHARGING') {
              this.startNextPendingKO();
            }
          } else if (isActive && (phase === 'PLAYER_CONTROL' || phase === 'CHARGING')) {
            worm.isCharging = false;
            worm.chargeRatio = 0;
            this.turnMachine.notifyActiveWormLost();
          }
        }
      }

      if (outcome.drowned) {
        this.drownWorm(worm, false);
        continue;
      }

      if (!worm.grounded) {
        worm.animState = 'flying';
      } else if (!isActive && this.turnMachine.phase !== 'MATCH_OVER') {
        worm.animState = worm.hurtTimer > 0 ? 'hurt' : 'idle';
      }
    }
  }

  private drownWorm(worm: WormEntity, fromSuddenDeath: boolean): void {
    if (!worm.alive) return;
    if (this.isTutorialProtected(worm) && this.respawnTutorialWorm(worm)) return;
    worm.alive = false;
    worm.drowned = true;
    worm.hp = 0;
    worm.animState = 'ko';
    worm.rope.active = false;
    worm.dig.active = false;

    const biome = getBiomeById(this.config.biome);
    this.stats.recordDrowning(worm.teamId);

    // Only credit KO if an enemy actually knocked this worm recently (not Sudden Death or self-drown!)
    if (
      !fromSuddenDeath &&
      worm.lastDamagedByTeamId &&
      worm.lastDamagedByTeamId !== worm.teamId &&
      worm.lastDamagedAt !== undefined &&
      this.elapsedTime - worm.lastDamagedAt <= 8.0
    ) {
      const killerWorm = worm.lastDamagedByWormId
        ? this.wormById.get(worm.lastDamagedByWormId)
        : undefined;
      this.stats.recordKO(
        worm.lastDamagedByTeamId,
        worm.teamId,
        killerWorm?.ownerPlayerId,
      );
      if (!this.config.demoMode) {
        const ringAward = this.skillshots.recordRingOut();
        if (ringAward) {
          this.emitFloatingText(worm.x, this.waterLevel - 56, ringAward.labelEs, ringAward.color, 1.2);
          this.pushLog(ringAward.labelEs);
          this.emitEvent({ type: 'skillshot', x: worm.x, y: this.waterLevel, text: ringAward.labelEs, color: ringAward.color, value: ringAward.xpBonus });
        }
        const multiKo = this.skillshots.recordEnemyKo();
        if (multiKo) {
          this.emitFloatingText(worm.x, this.waterLevel - 82, multiKo.labelEs, multiKo.color, 1.25);
          this.pushLog(multiKo.labelEs);
          this.emitEvent({ type: 'skillshot', x: worm.x, y: this.waterLevel, text: multiKo.labelEs, color: multiKo.color, value: multiKo.xpBonus });
        }
      }
    }

    const drownHeadline =
      biome.id === 'kanto_meadow'
        ? formatTemplate(this.dialogueRng.pick(TICKER_DROWN_TEMPLATES), { name: worm.name })
        : `¡${worm.name} ${biome.fluidDrownVerb}!`;
    this.pushLog(drownHeadline);
    this.emitFloatingText(
      worm.x,
      this.waterLevel - 28,
      `¡${worm.name} ${biome.fluidDestination}!`,
      biome.isLavaLike ? '#FB923C' : '#38BDF8',
      1.15,
    );
    this.emitEvent({
      type: 'splash',
      x: worm.x,
      y: this.waterLevel,
      isLava: biome.isLavaLike,
      intensity: 1.4,
    });

    if (!this.firstBloodEmitted && !this.config.demoMode) {
      this.firstBloodEmitted = true;
      this.emitEvent({ type: 'first_blood', x: worm.x, y: this.waterLevel, wormId: worm.id });
    }
    const teamAliveLeft = this.worms.filter((w) => w.teamId === worm.teamId && w.alive && w.hp > 0).length;
    if (!this.config.demoMode) {
      if (teamAliveLeft === 0) {
        this.emitEvent({ type: 'team_eliminated', x: worm.x, y: this.waterLevel, teamId: worm.teamId });
      } else if (teamAliveLeft === 1) {
        this.emitEvent({ type: 'last_worm', x: worm.x, y: this.waterLevel, teamId: worm.teamId });
      }
    }

    if (worm.id === this.activeWormId) {
      this.turnMachine.notifyActiveWormLost();
    }
  }

  private killWormOnLand(worm: WormEntity, killerTeamId?: string): void {
    if (!worm.alive) return;
    worm.alive = false;
    worm.hp = 0;
    worm.dyingPhase = 'none';
    worm.animState = 'ko';
    worm.tombstoneX = worm.x;
    worm.tombstoneY = worm.y - 4;
    worm.tombstoneVx = this.rng.range(-28, 28);
    worm.tombstoneVy = -115;
    worm.tombstoneAngle = 0;
    worm.tombstoneGrounded = false;

    const killerWorm = worm.lastDamagedByWormId
      ? this.wormById.get(worm.lastDamagedByWormId)
      : undefined;
    this.stats.recordKO(
      killerTeamId,
      worm.teamId,
      killerWorm?.ownerPlayerId,
      killerWorm?.id,
      this.lastFiredWormId === killerWorm?.id ? this.lastFiredWeaponId : undefined,
    );
    this.pushLog(formatTemplate(this.dialogueRng.pick(TICKER_KO_TEMPLATES), { name: worm.name }));
    this.emitFloatingText(worm.x, worm.y - 34, '¡BOOM! ¡KO!', '#EF4444', 1.35);
    if (!this.firstBloodEmitted && !this.config.demoMode) {
      this.firstBloodEmitted = true;
      this.emitEvent({ type: 'first_blood', x: worm.x, y: worm.y, wormId: worm.id });
    }
    const teamAliveOnLand = this.worms.filter((w) => w.teamId === worm.teamId && w.alive && w.hp > 0).length;
    if (!this.config.demoMode) {
      if (teamAliveOnLand === 0) {
        this.emitEvent({ type: 'team_eliminated', x: worm.x, y: worm.y, teamId: worm.teamId });
      } else if (teamAliveOnLand === 1) {
        this.emitEvent({ type: 'last_worm', x: worm.x, y: worm.y, teamId: worm.teamId });
      }
    }

    // Spawn a Cursed Zone where the worm fell (boosts Ghost attacks!)
    this.surfaceZones.spawnCursedZone(worm.x, worm.y);

    // Reactive teammate KO dialogue referencing the fallen ally by name!
    if (!this.config.demoMode) {
      const teammate = this.worms.find(
        (w) => w.alive && w.hp > 0 && w.teamId === worm.teamId && w.id !== worm.id,
      );
      if (teammate && this.rng.chance(0.85)) {
        const line = formatTemplate(this.dialogueRng.pick(TEAMMATE_KO_QUIPS), { ally: worm.name });
        this.spawnSpeechBubble(teammate, line, 2.6);
      }
    }

    // Tombstone death detonation: mini-crater + blast damage & knockback
    const aliveBeforeTombstone = this.worms.filter((w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId).length;
    this.triggerExplosion({
      cx: worm.x,
      cy: worm.y,
      blastRadius: 34,
      baseDamage: 22,
      weaponKnockback: 1.2,
      attackType: 'neutral_mine',
      weaponId: 'mine',
      attackerTeamId: worm.teamId,
      destroysTerrain: true,
    });
    const aliveAfterTombstone = this.worms.filter((w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId).length;
    if (aliveAfterTombstone < aliveBeforeTombstone) {
      this.stats.tombstoneKills += aliveBeforeTombstone - aliveAfterTombstone;
    }
  }

  // ==================== CRATES & MINES ====================

  private spawnRandomCrate(): void {
    // Expire stale uncollected crates older than STALE_CRATE_ROUNDS so map never locks up
    const curRound = this.turnMachine.roundCount;
    for (const c of this.crates) {
      if (c.alive && c.spawnedRound !== undefined && curRound - c.spawnedRound >= STALE_CRATE_ROUNDS) {
        c.alive = false;
      }
    }
    this.crates = this.crates.filter((c) => c.alive);

    const pickupCount = this.crates.filter((c) => c.alive && c.kind !== 'mine').length;
    const mineCount = this.crates.filter((c) => c.alive && c.kind === 'mine').length;

    let kind: CrateKind;
    if (pickupCount >= MAX_PICKUP_CRATES && mineCount >= MAX_ACTIVE_MINES) {
      const oldest = this.crates.shift();
      if (oldest) oldest.alive = false;
      kind = CrateManager.pickDropKind(this.rng, false);
    } else if (pickupCount >= MAX_PICKUP_CRATES) {
      kind = 'mine';
    } else if (mineCount >= MAX_ACTIVE_MINES) {
      kind = CrateManager.pickDropKind(this.rng, false);
    } else {
      kind = CrateManager.pickDropKind(this.rng, true);
    }

    // Find open drop column & height (works cleanly inside Cavern roofs too!)
    let chosenX: number | null = null;
    let chosenY = 48;
    for (let attempt = 0; attempt < 24; attempt++) {
      const tx = this.rng.range(200, WORLD_WIDTH - 200);
      const dropY = this.terrain.findOpenDropY(tx, this.waterLevel - 40);
      if (dropY === null) continue;
      if (
        (kind === 'mine' || kind === 'trap') &&
        this.worms.some((w) => w.alive && Math.abs(w.x - tx) < 55)
      ) {
        continue;
      }
      chosenX = tx;
      chosenY = dropY;
      break;
    }

    if (chosenX === null) {
      this.pendingCrateSkip = true;
      return;
    }

    const rewardWeaponId =
      kind === 'ammo'
        ? this.rng.pick(CRATE_REWARD_WEAPONS)
        : kind === 'rare_weapon'
          ? CrateManager.createDroppedCrate({
              id: 'tmp',
              rng: this.rng,
              terrain: this.terrain,
              waterLevel: this.waterLevel,
              roundCount: curRound,
              kind: 'rare_weapon',
            })?.rewardWeaponId
          : undefined;

    const crate: CrateEntity = {
      id: this.nextId('crate'),
      kind,
      x: chosenX,
      y: chosenY,
      vy: 155,
      grounded: false,
      parachute: true,
      rewardWeaponId,
      mineArmed: false,
      mineTriggered: false,
      mineFuse: 1.2,
      spawnedRound: curRound,
      alive: true,
      bobPhase: 0,
    };

    this.crates.push(crate);
    this.activeCrateDropId = crate.id;
    this.camera.follow(crate.x, crate.y, true);

    const crateMeta: Record<CrateKind, { label: string; color: string }> = {
      medkit: { label: '¡Cae un Botiquín!', color: '#22C55E' },
      ammo: { label: '¡Cae una Caja de Arsenal!', color: '#F59E0B' },
      berry: { label: '¡Cae una Caja de Bayas!', color: '#EC4899' },
      mine: { label: '¡Cuidado: Mina Pokéball!', color: '#EF4444' },
      rare_weapon: { label: '🌟 ¡Cae una Caja de Arma Rara!', color: '#E879F9' },
      trap: { label: '¡Cae una Caja Misteriosa!', color: '#F59E0B' },
      weather: { label: '🌦️ ¡Cae una Caja de Clima!', color: '#38BDF8' },
      held_item: { label: '🎒 ¡Cae una Caja de Objeto!', color: '#14B8A6' },
    };
    this.bannerText = crateMeta[kind].label;
    this.bannerColor = crateMeta[kind].color;
    this.emitEvent({ type: 'crate_drop', x: crate.x, y: crate.y });
  }

  private updateCrates(dt: number): void {
    const biome = getBiomeById(this.config.biome);

    for (const crate of this.crates) {
      if (!crate.alive) continue;

      const step = Physics.stepCrate(
        crate,
        dt,
        this.wind,
        this.waterLevel,
        this.terrain,
      );

      if (step.drowned) {
        this.emitEvent({
          type: 'splash',
          x: crate.x,
          y: this.waterLevel,
          isLava: biome.isLavaLike,
        });
        if (crate.id === this.activeCrateDropId) {
          this.activeCrateDropId = null;
          this.turnMachine.notifyCrateSettled();
        }
        continue;
      }

      if (step.landed) {
        this.emitEvent({ type: 'crate_land', x: crate.x, y: crate.y, crateKind: crate.kind });
      }
      if (step.landed && crate.id === this.activeCrateDropId) {
        this.activeCrateDropId = null;
        // If a mine landed right next to a worm, trigger immediately inside CRATE_DROP so it won't hijack next turn
        if (crate.kind === 'mine') {
          const nearWorm = this.worms.some(
            (w) => w.alive && w.hp > 0 && Math.hypot(w.x - crate.x, w.y - crate.y) < 34,
          );
          if (nearWorm) {
            crate.mineTriggered = true;
            crate.mineFuse = 1.2;
            this.emitEvent({ type: 'mine_beep', x: crate.x, y: crate.y });
            this.emitFloatingText(crate.x, crate.y - 22, '¡BIP BIP!', '#EF4444', 1.0);
          }
        }
        this.turnMachine.notifyCrateSettled();
      }

      if (crate.kind === 'mine') {
        if (crate.mineArmed && !crate.mineTriggered) {
          for (const worm of this.worms) {
            if (!worm.alive || worm.hp <= 0) continue;
            if (Math.hypot(worm.x - crate.x, worm.y - crate.y) < 34) {
              crate.mineTriggered = true;
              crate.mineFuse = 1.2;
              this.emitEvent({ type: 'mine_beep', x: crate.x, y: crate.y });
              this.emitFloatingText(crate.x, crate.y - 22, '¡BIP BIP!', '#EF4444', 1.0);
              break;
            }
          }
        }
        if (crate.mineTriggered) {
          crate.mineFuse = (crate.mineFuse ?? 1.2) - dt;
          if (crate.mineFuse <= 0) {
            crate.alive = false;
            // Mines use neutral_mine type (no Fire resistance / no Flamethrower side-effects!)
            this.triggerExplosion({
              cx: crate.x,
              cy: crate.y,
              blastRadius: 48,
              baseDamage: 36,
              weaponKnockback: 1.35,
              attackType: 'neutral_mine',
              weaponId: 'mine',
              destroysTerrain: true,
            });
          }
        }
        continue;
      }

      // Medkit & Ammo pickup ONLY for alive worms with HP > 0 (never resurrect 0 HP worms!)
      for (const worm of this.worms) {
        if (!worm.alive || worm.hp <= 0) continue;
        if (Math.hypot(worm.x - crate.x, worm.y - crate.y) < 26) {
          crate.alive = false;
          const team = this.teams.find((t) => t.id === worm.teamId);
          if (crate.kind === 'medkit') {
            const heal = Math.min(35, worm.maxHp - worm.hp);
            worm.hp = Math.min(worm.maxHp, worm.hp + 35);
            const hadStatus =
              worm.status.burnTurns > 0 ||
              worm.status.poisonTurns > 0 ||
              worm.status.paralyzeTurns > 0;
            worm.status.burnTurns = 0;
            worm.status.poisonTurns = 0;
            worm.status.paralyzeTurns = 0;
            if (hadStatus) {
              this.emitEvent({ type: 'status_cure', x: worm.x, y: worm.y, wormId: worm.id });
            }
            const text =
              heal > 0
                ? `+${heal} HP${hadStatus ? ' y Curado' : ''}`
                : hadStatus
                  ? '¡Estados curados!'
                  : '¡Salud al máximo!';
            this.emitFloatingText(worm.x, worm.y - 32, text, '#4ADE80', 1.1);
            this.pushLog(`${worm.name} recogió un Botiquín (${text}).`);
          } else if (crate.kind === 'berry') {
            const heal = Math.min(20, worm.maxHp - worm.hp);
            worm.hp = Math.min(worm.maxHp, worm.hp + 20);
            const berryHadStatus =
              worm.status.burnTurns > 0 ||
              worm.status.poisonTurns > 0 ||
              worm.status.paralyzeTurns > 0;
            worm.status.burnTurns = 0;
            worm.status.poisonTurns = 0;
            worm.status.paralyzeTurns = 0;
            if (berryHadStatus) {
              this.emitEvent({ type: 'status_cure', x: worm.x, y: worm.y, wormId: worm.id });
            }
            this.grantEvolutionCharge(worm, 30);
            this.emitFloatingText(
              worm.x,
              worm.y - 32,
              `🍓 +${heal} HP · +30% Evo`,
              '#EC4899',
              1.15,
            );
            this.pushLog(`${worm.name} devoró una Caja de Bayas (+${heal} HP, limpio y +30% ⭐)!`);
          } else if (crate.kind === 'ammo' && team && crate.rewardWeaponId) {
            const wDef = getWeaponById(crate.rewardWeaponId);
            if (team.ammo[wDef.id] !== Infinity) {
              team.ammo[wDef.id] = (team.ammo[wDef.id] ?? 0) + 1;
            }
            this.emitFloatingText(worm.x, worm.y - 32, `+1 ${wDef.name}`, '#FACC15', 1.1);
            this.pushLog(`${worm.name} encontró +1 ${wDef.name}!`);
          } else if (team) {
            CrateManager.resolvePickup(crate, worm, team, this.rng, {
              emitFloatingText: (x, y, txt, col, sc) => this.emitFloatingText(x, y, txt, col, sc),
              pushLog: (msg) => this.pushLog(msg),
              triggerTrapBlast: (bx, by) => {
                this.triggerExplosion({
                  cx: bx,
                  cy: by,
                  blastRadius: 42,
                  baseDamage: 26,
                  weaponKnockback: 1.25,
                  attackType: 'neutral_mine',
                  weaponId: 'mine',
                  destroysTerrain: true,
                });
              },
              triggerWeatherShift: (nextWeather) => {
                this.applyWeatherChange(nextWeather, 4);
              },
            });
          }
          this.emitEvent({ type: 'crate_pickup', x: crate.x, y: crate.y, crateKind: crate.kind });
          if (crate.id === this.activeCrateDropId) {
            this.activeCrateDropId = null;
            this.turnMachine.notifyCrateSettled();
          }
          this.emitHudSnapshot();
          break;
        }
      }
    }

    this.crates = this.crates.filter((c) => c.alive);
  }

  // ==================== HELPERS & SNAPSHOTS ====================

  private hasActiveActions(): boolean {
    if (this.projectiles.some((p) => p.alive)) return true;
    if (this.fallingChunks.length > 0) return true;
    if (this.pendingLightnings.length > 0) return true;
    if (this.hyperBeam?.active) return true;
    if (this.worms.some((w) => w.alive && w.dig.active)) return true;
    if (this.crates.some((c) => c.alive && c.kind === 'mine' && c.mineTriggered)) {
      return true;
    }
    return false;
  }

  private areAllWormsSettled(): boolean {
    for (const w of this.worms) {
      if (!w.alive) continue;
      if (!w.grounded) return false;
      if (Math.hypot(w.vx, w.vy) > 18) return false;
    }
    return true;
  }

  private countSurvivingTeams(): number {
    let aliveTeams = 0;
    for (const t of this.teams) {
      if (this.worms.some((w) => w.teamId === t.id && w.alive && w.hp > 0)) {
        aliveTeams++;
      }
    }
    return aliveTeams;
  }

  private updateCameraFocus(dt: number): void {
    const a = this.renderAlpha;
    if (this.activeDyingWormId) {
      const dying = this.wormById.get(this.activeDyingWormId);
      if (dying) this.camera.follow(dying.prevX + (dying.x - dying.prevX) * a, dying.prevY + (dying.y - dying.prevY) * a);
    } else if (this.turnMachine.phase === 'CRATE_DROP' && this.activeCrateDropId) {
      const crate = this.crates.find((c) => c.id === this.activeCrateDropId);
      if (crate) {
        const cx = crate.prevX !== undefined ? crate.prevX + (crate.x - crate.prevX) * a : crate.x;
        const cy = crate.prevY !== undefined ? crate.prevY + (crate.y - crate.prevY) * a : crate.y;
        this.camera.follow(cx, cy);
      }
    } else if (this.projectiles.length > 0) {
      const p = this.projectiles[0];
      const px = p.prevX !== undefined ? p.prevX + (p.x - p.prevX) * a : p.x;
      const py = p.prevY !== undefined ? p.prevY + (p.y - p.prevY) * a : p.y;
      this.camera.follow(px, py);
    } else if (this.hyperBeam?.active) {
      this.camera.follow(this.hyperBeam.originX, this.hyperBeam.originY);
    } else {
      const activeWorm = this.getActiveWorm();
      if (activeWorm && activeWorm.alive) {
        const wx = activeWorm.prevX + (activeWorm.x - activeWorm.prevX) * a;
        const wy = activeWorm.prevY + (activeWorm.y - activeWorm.prevY) * a;
        this.camera.follow(wx, wy);
      }
    }
    this.camera.update(dt);
  }

  private pushLog(msg: string): void {
    this.tickerText = msg;
    this.tickerTimer = 3.2;
    this.tickerId++;
    this.eventLog.unshift(msg);
    if (this.eventLog.length > 8) this.eventLog.pop();
    this.hudDirty = true;
  }

  private emitFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number = 1,
  ): void {
    this.emitEvent({ type: 'floating_text', x, y, text, color, scale });
  }

  private emitEvent(event: EngineEvent): void {
    this.listeners.onEvent?.(event);
  }

  private getStableActiveTeamAmmo(activeTeam: TeamState | undefined): Record<WeaponId, number> {
    if (!activeTeam) {
      if (!this.cachedAmmoRef) this.cachedAmmoRef = createInitialAmmo();
      return this.cachedAmmoRef;
    }
    // Fast numeric hash of ammo counts (avoids allocating a 30-weapon concatenated string every emit!)
    let h = 2166136261;
    const ammo = activeTeam.ammo;
    for (const k in ammo) {
      const v = ammo[k as WeaponId];
      const n = v === Infinity ? 999 : (v | 0);
      h = Math.imul(h ^ (n + 17), 16777619);
    }
    const key = `${activeTeam.id}:${h >>> 0}`;
    if (key !== this.cachedAmmoKey || !this.cachedAmmoRef) {
      this.cachedAmmoKey = key;
      this.cachedAmmoRef = { ...ammo };
    }
    return this.cachedAmmoRef;
  }

  private computeTurnQueue(): {
    queue: NonNullable<HudSnapshot['turnQueue']>;
    turnsUntilMyTurn: number | null;
  } {
    // Memoize turn queue across HUD emits until turn/active worm/alive HP flags change!
    let qKey = `${this.activeTeamIndex}|${this.activeWormId}|${this.localPlayerId ?? ''}|`;
    for (let i = 0; i < this.teams.length; i++) qKey += `${this.teams[i].nextWormIndex},`;
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      qKey += w.alive && w.hp > 0 ? (w.botControlled ? 'b' : 'h') : '0';
    }
    if (qKey === this.cachedTurnQueueKey && this.cachedTurnQueueResult.queue.length > 0) {
      return this.cachedTurnQueueResult;
    }
    this.cachedTurnQueueKey = qKey;

    const queue: NonNullable<HudSnapshot['turnQueue']> = [];
    if (this.teams.length === 0) {
      this.cachedTurnQueueResult = { queue, turnsUntilMyTurn: null };
      return this.cachedTurnQueueResult;
    }

    const activeWorm = this.getActiveWorm();
    const activeTeam = this.getActiveTeam();
    if (activeWorm && activeTeam && activeWorm.alive && activeWorm.hp > 0) {
      queue.push({
        wormId: activeWorm.id,
        name: activeWorm.name,
        ownerPlayerId: activeWorm.ownerPlayerId,
        ownerName: activeWorm.ownerName,
        skinId: activeWorm.skinId,
        teamId: activeTeam.id,
        teamColor: activeTeam.color,
        botControlled: activeWorm.botControlled || activeTeam.controller !== 'human',
        isCurrent: true,
      });
    }

    // Tutorial: only the player ever plays, so there is no queue to show
    if (this.config.tutorial) {
      this.cachedTurnQueueResult = { queue, turnsUntilMyTurn: null };
      return this.cachedTurnQueueResult;
    }

    // Predict next 5 upcoming turns across surviving teams
    const cursors = this.teams.map((t) => t.nextWormIndex);
    let teamIdx = this.activeTeamIndex;
    let safety = 0;
    while (queue.length < 6 && safety < 24) {
      safety++;
      teamIdx = (teamIdx + 1) % this.teams.length;
      const t = this.teams[teamIdx];
      const count = t.wormIds.length;
      let picked: WormEntity | undefined;
      for (let i = 0; i < count; i++) {
        const idx = (cursors[teamIdx] + i) % count;
        const w = this.wormById.get(t.wormIds[idx]);
        if (w && w.alive && w.hp > 0) {
          picked = w;
          cursors[teamIdx] = (idx + 1) % count;
          break;
        }
      }
      if (picked) {
        queue.push({
          wormId: picked.id,
          name: picked.name,
          ownerPlayerId: picked.ownerPlayerId,
          ownerName: picked.ownerName,
          skinId: picked.skinId,
          teamId: t.id,
          teamColor: t.color,
          botControlled: picked.botControlled || t.controller !== 'human',
          isCurrent: false,
        });
      }
    }

    let turnsUntilMyTurn: number | null = null;
    if (this.localPlayerId) {
      for (let i = 0; i < queue.length; i++) {
        if (queue[i].ownerPlayerId === this.localPlayerId && !queue[i].botControlled) {
          turnsUntilMyTurn = i;
          break;
        }
      }
    }
    this.cachedTurnQueueResult = { queue, turnsUntilMyTurn };
    return this.cachedTurnQueueResult;
  }

  // ==================== TACTICAL SYSTEMS: WEATHER, EVOLUTION, BIOME EVENTS, LEGENDARY & CLOCK ====================

  private applyWeatherChange(next: WeatherId, turns: number, customLog?: string): void {
    this.weather = next;
    this.weatherTurnsLeft = turns;
    const def = getWeatherById(next);
    this.pushLog(customLog ?? `${def.emoji} ¡El clima cambia a ${def.name}! (${def.shortEffect})`);
    this.emitEvent({
      type: 'weather_change',
      text: next,
      color: def.color,
    });
    this.hudDirty = true;
  }

  private grantEvolutionCharge(worm: WormEntity, amount: number): void {
    if (!worm.alive || worm.evolved || amount <= 0) return;
    worm.evolutionCharge = Math.min(100, (worm.evolutionCharge ?? 0) + amount);
    if (worm.evolutionCharge >= 100) {
      this.evolveWorm(worm);
    }
  }

  private evolveWorm(worm: WormEntity): void {
    if (worm.evolved || !worm.alive) return;
    const skin = getSkinById(worm.skinId);
    worm.evolved = true;
    worm.evolutionCharge = 100;
    worm.maxHp += 25;
    worm.hp = Math.min(worm.maxHp, worm.hp + 25);
    this.wormsEvolved += 1;
    this.emitFloatingText(
      worm.x,
      worm.y - 44,
      `⭐ ¡${skin.evolvedName.toUpperCase()}!`,
      '#FACC15',
      1.4,
    );
    this.pushLog(`⭐ ¡${worm.name} evolucionó a ${skin.evolvedName}! (+25 HP, +peso, +15% daño)`);
    this.emitEvent({
      type: 'evolution',
      x: worm.x,
      y: worm.y,
      wormId: worm.id,
      skinId: worm.skinId,
      color: '#FACC15',
    });
    if (!this.config.demoMode) {
      this.spawnSpeechBubble(worm, this.dialogueRng.pick(EVOLUTION_QUIPS), 2.2, '#FACC15');
    }
    this.hudDirty = true;
  }

  private chargeLegendaryBar(team: TeamState, amount: number): void {
    if (team.legendaryTriggered || amount <= 0) return;
    team.legendaryCharge = Math.min(100, (team.legendaryCharge ?? 0) + amount);
    if (team.legendaryCharge >= 100) {
      team.legendaryTriggered = true;
      // Pick healthiest alive enemy worm as target for the Legendary Surge strike!
      const enemies = this.worms
        .filter((w) => w.alive && w.hp > 0 && w.teamId !== team.id)
        .sort((a, b) => b.hp - a.hp);
      const target = enemies[0];
      if (!target) return;
      this.pushLog(`🌟 ¡EVENTO LEGENDARIO de ${team.name}! ¡Rayquaworm desciende del cielo sobre ${target.name}!`);
      this.bannerText = `🌟 ¡INVOCACIÓN LEGENDARIA: ${team.name.toUpperCase()}!`;
      this.bannerColor = '#FACC15';
      this.emitEvent({
        type: 'legendary_event',
        x: target.x,
        y: target.y,
        teamId: team.id,
        color: '#FACC15',
      });
      // Rain 3 emerald-gold dragon meteors on the target zone!
      for (let i = -1; i <= 1; i++) {
        this.projectiles.push({
          id: this.nextId('leg_meteor'),
          weaponId: 'draco_meteor',
          kind: 'cluster_child',
          ownerWormId: team.wormIds[0] ?? '',
          ownerTeamId: team.id,
          type: 'dragon',
          x: Math.max(80, Math.min(WORLD_WIDTH - 80, target.x + i * 52)),
          y: 30 + Math.abs(i) * 28,
          vx: i * 18,
          vy: 280,
          radius: 8,
          age: 0,
          fuse: 0,
          restitution: 0,
          affectedByWind: 0.1,
          gravityScale: 0.85,
          baseDamage: 20,
          blastRadius: 42,
          knockback: 1.15,
          destroysTerrain: true,
          stuck: false,
          pierceRemaining: 0,
          inTerrain: false,
          rotation: Math.PI * 0.5,
          trailTimer: 0,
          alive: true,
        });
      }
      this.hudDirty = true;
    }
  }

  private spawnCavernStalactite(x: number): void {
    const safeX = Math.max(120, Math.min(WORLD_WIDTH - 120, x));
    // Verify solid cavern ceiling exists above dropY so stalactites never spawn from open sky!
    let hasRoof = false;
    for (let ry = 10; ry <= 140; ry += 10) {
      if (this.terrain.isSolid(safeX, ry)) {
        hasRoof = true;
        break;
      }
    }
    if (!hasRoof) return;
    const dropY = this.terrain.findOpenDropY(safeX, this.waterLevel - 60);
    if (dropY === null || dropY < 60) return;
    this.projectiles.push({
      id: this.nextId('stalactite'),
      weaponId: 'draco_meteor',
      kind: 'standard',
      ownerWormId: '',
      ownerTeamId: '',
      type: 'rock',
      x: safeX,
      y: dropY,
      vx: 0,
      vy: 140,
      radius: 7,
      age: 0,
      fuse: 0,
      restitution: 0,
      affectedByWind: 0,
      gravityScale: 1.05,
      baseDamage: 22,
      blastRadius: 34,
      knockback: 1.0,
      destroysTerrain: true,
      stuck: false,
      pierceRemaining: 0,
      inTerrain: false,
      rotation: Math.PI * 0.5,
      trailTimer: 0,
      alive: true,
    });
    this.pushLog('🪨 ¡Una estalactita se ha desprendido del techo!');
    this.emitEvent({ type: 'biome_event', x: safeX, y: dropY, text: 'stalactite', color: '#A8A29E' });
  }

  private triggerBiomeEvent(): void {
    const biomeId = this.config.biome;
    if (biomeId === 'cinnabar_volcano') {
      // Erupción volcánica: 2 rocas ígneas spawn in open air (never inside Cavern roof!)
      this.pushLog('🌋 ¡ERUPCIÓN EN VOLCÁN CANELA! ¡Cuidado con las rocas volcánicas!');
      this.emitEvent({ type: 'biome_event', text: 'volcano', color: '#F97316' });
      for (let i = 0; i < 2; i++) {
        const tx = this.rng.range(260, WORLD_WIDTH - 260);
        const openY =
          this.config.topography === 'cavern'
            ? this.terrain.findOpenDropY(tx, this.waterLevel - 90)
            : 28;
        if (openY === null) continue;
        this.projectiles.push({
          id: this.nextId('volc_rock'),
          weaponId: 'flamethrower',
          kind: 'standard',
          ownerWormId: '',
          ownerTeamId: '',
          type: 'fire',
          x: tx,
          y: openY,
          vx: this.rng.range(-55, 55),
          vy: 150,
          radius: 8,
          age: 0,
          fuse: 0,
          restitution: 0,
          affectedByWind: 0.15,
          gravityScale: 0.95,
          baseDamage: 22,
          blastRadius: 40,
          knockback: 1.1,
          destroysTerrain: true,
          stuck: false,
          pierceRemaining: 0,
          inTerrain: false,
          statusEffect: { type: 'burn', chance: 0.45 },
          rotation: Math.PI * 0.5,
          trailTimer: 0,
          alive: true,
        });
      }
    } else if (biomeId === 'seafoam_islands') {
      // Marea helada acotada (oscila hasta +28px en vez de acumularse infinitamente!)
      if (this.seafoamTideOffset < 28) {
        this.seafoamTideOffset += 14;
        this.waterLevel = Math.max(120, this.waterLevel - 14);
      } else {
        this.seafoamTideOffset -= 14;
        this.waterLevel = Math.min(INITIAL_WATER_LEVEL, this.waterLevel + 14);
      }
      const tx = this.rng.range(260, WORLD_WIDTH - 260);
      const sy = this.terrain.findSurfaceY(tx, 40, this.waterLevel - 20);
      if (sy !== null) {
        this.surfaceZones.addZone({
          kind: 'ice',
          x: tx,
          y: sy,
          radius: 72,
          turnsRemaining: 4,
        });
      }
      this.pushLog('🌊❄️ ¡Sube la marea helada en Islas Espuma y el terreno se congela!');
      this.emitEvent({ type: 'biome_event', text: 'seafoam', color: '#67E8F9' });
    } else if (biomeId === 'kanto_meadow') {
      // Cosecha de Bayas o Voltorb salvaje neutral
      const tx = this.rng.range(280, WORLD_WIDTH - 280);
      const dropY = this.terrain.findOpenDropY(tx, this.waterLevel - 40);
      if (dropY !== null) {
        if (this.rng.chance(0.55)) {
          this.crates.push({
            id: this.nextId('crate'),
            kind: 'berry',
            x: tx,
            y: dropY,
            vy: 140,
            grounded: false,
            parachute: true,
            spawnedRound: this.turnMachine.roundCount,
            alive: true,
            bobPhase: 0,
          });
          this.pushLog('🍓 ¡Lluvia de Bayas silvestres en Pradera Kanto!');
        } else {
          this.projectiles.push({
            id: this.nextId('wild_voltorb'),
            weaponId: 'rolling_voltorb',
            kind: 'voltorb',
            ownerWormId: '',
            ownerTeamId: '',
            type: 'electric',
            x: tx,
            y: dropY + 12,
            vx: 0,
            vy: 0,
            radius: 9,
            age: 0,
            fuse: 3.0,
            restitution: 0.3,
            affectedByWind: 0,
            gravityScale: 1.0,
            baseDamage: 26,
            blastRadius: 46,
            knockback: 1.25,
            destroysTerrain: true,
            stuck: false,
            pierceRemaining: 0,
            inTerrain: false,
            voltorbFacing: this.rng.chance(0.5) ? 1 : -1,
            voltorbHopTimer: 0.5,
            rotation: 0,
            trailTimer: 0,
            alive: true,
          });
          this.pushLog('⚡ ¡Un Voltorb salvaje rueda por Pradera Kanto!');
        }
        this.emitEvent({ type: 'biome_event', x: tx, y: dropY, text: 'meadow', color: '#4ADE80' });
      }
    } else if (biomeId === 'lavender_tower') {
      const tx = this.rng.range(260, WORLD_WIDTH - 260);
      const sy = this.terrain.findSurfaceY(tx, 40, this.waterLevel - 20);
      if (sy !== null) {
        this.surfaceZones.spawnCursedZone(tx, sy);
        this.pushLog('👻 ¡Energía espectral maldice el suelo de Torre Lavanda (+20% Fantasma)!');
        this.emitEvent({ type: 'biome_event', x: tx, y: sy, text: 'lavender', color: '#A855F7' });
      }
    }
  }

  private updateAimPanicAndChessClock(dt: number): void {
    const phase = this.turnMachine.phase;
    const activeWorm = this.getActiveWorm();
    const activeTeam = this.getActiveTeam();

    // Chess clock deduction during PLAYER_CONTROL / CHARGING
    if (
      this.config.chessClockEnabled &&
      activeTeam &&
      activeTeam.chessClockRemaining !== undefined &&
      (phase === 'PLAYER_CONTROL' || phase === 'CHARGING')
    ) {
      activeTeam.chessClockRemaining = Math.max(0, activeTeam.chessClockRemaining - dt);
      if (activeTeam.chessClockRemaining <= 0 && this.turnMachine.turnTimer > 5) {
        this.turnMachine.turnTimer = 5;
        this.pushLog(`⏱️ ¡${activeTeam.name} agotó su reloj de ajedrez! Turnos relámpago de 5s.`);
      }
    }

    // Aim panic visual flag: worms scare when an enemy aims right at them!
    if ((phase !== 'PLAYER_CONTROL' && phase !== 'CHARGING') || !activeWorm || !activeWorm.alive) {
      for (let i = 0; i < this.worms.length; i++) this.worms[i].aimedAt = false;
      return;
    }

    const { dirX, dirY } = WeaponExecutor.getAimVector(activeWorm);
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      if (!w.alive || w.hp <= 0 || w.teamId === activeWorm.teamId) {
        w.aimedAt = false;
        continue;
      }
      const dx = w.x - activeWorm.x;
      const dy = w.y - activeWorm.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 24 && dist < 520) {
        const dot = (dx * dirX + dy * dirY) / dist;
        const isTargeted = dot > 0.965;
        if (isTargeted && !w.aimedAt && this.aimPanicCooldown <= 0 && !this.config.demoMode) {
          this.aimPanicCooldown = 5.5;
          if (this.dialogueRng.chance(0.5)) {
            this.spawnSpeechBubble(w, this.dialogueRng.pick(AIM_PANIC_QUIPS), 1.6);
          }
        }
        w.aimedAt = isTargeted;
      } else {
        w.aimedAt = false;
      }
    }
  }

  getHudSnapshot(): HudSnapshot {
    const activeTeam = this.getActiveTeam() ?? this.teams[0];
    const activeWorm = this.getActiveWorm() ?? this.worms[0];
    const activeSkin = activeWorm
      ? getSkinById(activeWorm.skinId)
      : getSkinById('charizorm');

    // Cache nearest enemy lookup (recomputed only when active worm or enemy positions move > 16px)
    const neKey = activeWorm
      ? `${activeWorm.id}:${Math.round(activeWorm.x / 16)}:${Math.round(activeWorm.y / 16)}:${this.turnMachine.turnCount}`
      : '';
    if (neKey !== this.cachedNearestEnemyKey) {
      this.cachedNearestEnemyKey = neKey;
      let nearestEnemy: WormEntity | null = null;
      let nearestDistSq = Infinity;
      if (activeWorm) {
        for (let i = 0; i < this.worms.length; i++) {
          const w = this.worms[i];
          if (!w.alive || w.hp <= 0 || w.teamId === activeWorm.teamId) continue;
          const dx = w.x - activeWorm.x;
          const dy = w.y - activeWorm.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < nearestDistSq) {
            nearestDistSq = d2;
            nearestEnemy = w;
          }
        }
      }
      this.cachedNearestEnemy = {
        type: nearestEnemy?.type ?? null,
        name: nearestEnemy?.name ?? null,
      };
    }
    const nearestEnemy = this.cachedNearestEnemy;

    // Cache teamsSummary when HP, alive counts, legendary charge, and chess clock haven't changed
    let teamsKey = '';
    for (let ti = 0; ti < this.teams.length; ti++) {
      const t = this.teams[ti];
      let totalHp = 0;
      let maxTotalHp = 0;
      let aliveCount = 0;
      for (let i = 0; i < t.wormIds.length; i++) {
        const w = this.wormById.get(t.wormIds[i]);
        if (!w) continue;
        maxTotalHp += w.maxHp;
        if (w.alive && w.hp > 0) {
          totalHp += w.hp;
          aliveCount++;
        }
      }
      const leg = Math.round(t.legendaryCharge ?? 0);
      const clk = t.chessClockRemaining !== undefined ? Math.ceil(t.chessClockRemaining) : -1;
      teamsKey += `${t.id}:${totalHp}/${maxTotalHp}:${aliveCount}:${leg}:${clk}|`;
    }
    if (teamsKey !== this.cachedTeamsSummaryKey) {
      this.cachedTeamsSummaryKey = teamsKey;
      this.cachedTeamsSummary = this.teams.map((t) => {
        let totalHp = 0;
        let maxTotalHp = 0;
        let aliveCount = 0;
        for (let i = 0; i < t.wormIds.length; i++) {
          const w = this.wormById.get(t.wormIds[i]);
          if (!w) continue;
          maxTotalHp += w.maxHp;
          if (w.alive && w.hp > 0) {
            totalHp += w.hp;
            aliveCount++;
          }
        }
        return {
          id: t.id,
          name: t.name,
          color: t.color,
          controller: t.controller,
          totalHp,
          maxTotalHp,
          aliveCount,
          legendaryCharge: Math.round(t.legendaryCharge ?? 0),
          chessClockRemaining:
            t.chessClockRemaining !== undefined ? Math.ceil(t.chessClockRemaining) : undefined,
        };
      });
    }
    const teamsSummary = this.cachedTeamsSummary;

    const { queue: turnQueue, turnsUntilMyTurn } = this.computeTurnQueue();
    const grudgeWorm = activeWorm?.grudgeTargetWormId
      ? this.wormById.get(activeWorm.grudgeTargetWormId)
      : undefined;

    return {
      phase: this.turnMachine.phase as TurnPhase,
      turnCount: this.turnMachine.turnCount,
      roundCount: this.turnMachine.roundCount,
      activeTeamTurnNumber: Math.max(1, activeTeam?.turnsTaken ?? 1),
      turnTimer: Math.max(0, this.turnMachine.turnTimer),
      wind: this.wind,
      waterLevel: this.waterLevel,
      suddenDeathActive: this.turnMachine.suddenDeathActive,
      suddenDeathVariant: this.suddenDeathVariant,
      timeOfDay: this.timeOfDay,
      combatLog: this.combatLog.slice(0, 30),
      activeTeamId: activeTeam?.id ?? '',
      activeWormId: activeWorm?.id ?? '',
      activeWormName: activeWorm?.evolved ? activeSkin.evolvedName : (activeWorm?.name ?? ''),
      activeWormOwnerPlayerId: activeWorm?.ownerPlayerId,
      activeWormOwnerName: activeWorm?.ownerName,
      activeWormBotControlled: activeWorm?.botControlled,
      activeWormSkinId: activeSkin.id,
      activeWormType: activeSkin.type,
      activeWormRole: activeSkin.role,
      activeWormWeight: activeWorm ? Number(CombatResolver.getEffectiveWeight(activeWorm).toFixed(2)) : activeSkin.weight,
      activeWormHp: activeWorm?.hp ?? 0,
      activeWormMaxHp: activeWorm?.maxHp ?? 100,
      activeWormStamina: Math.round(activeWorm?.stamina ?? activeSkin.maxStamina),
      activeWormMaxStamina: activeWorm?.maxStamina ?? activeSkin.maxStamina,
      activeWormEvolutionCharge: Math.round(activeWorm?.evolutionCharge ?? 0),
      activeWormEvolved: Boolean(activeWorm?.evolved),
      activeWormHeldItem: activeWorm?.heldItem ?? 'none',
      activeWormHeldItemUsed: Boolean(activeWorm?.heldItemUsed),
      activeWormGrudgeTargetName: grudgeWorm && grudgeWorm.alive ? grudgeWorm.name : null,
      activeWormPassiveName: activeSkin.passiveName,
      activeWormPassiveDesc: activeSkin.passiveDescription,
      activeTeamController: activeTeam?.controller ?? 'human',
      selectedWeapon: activeTeam?.selectedWeapon ?? 'flamethrower',
      grenadeFuse: activeTeam?.grenadeFuse ?? 3,
      airstrikeDirection: activeTeam?.airstrikeDirection ?? 1,
      activeTeamAmmo: this.getStableActiveTeamAmmo(activeTeam),
      weather: this.weather,
      nextWeather: this.nextWeather,
      weatherTurnsLeft: this.weatherTurnsLeft,
      combosTriggered: this.combosTriggered,
      teams: teamsSummary,
      nearestEnemyType: nearestEnemy.type,
      nearestEnemyName: nearestEnemy.name,
      bannerText: this.bannerText,
      bannerColor: this.bannerColor,
      tickerText: this.tickerText,
      tickerId: this.tickerId,
      killCamActive: this.killCamTimer > 0,
      eventLog: this.eventLog.slice(),
      matchSummary: this.matchSummary,
      turnQueue,
      turnsUntilMyTurn,
    };
  }

  private emitHudSnapshot(force: boolean = false): void {
    if (!this.listeners.onHudUpdate) return;
    // Throttle online HUD checks to max 10Hz unless forced — WITH trailing flush so final HP/timer NEVER stays stale!
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && this.remoteControlled && nowMs - this.lastOnlineHudEmitAt < 95) {
      this.pendingOnlineHudFlush = true;
      return;
    }

    // Never fire React HUD re-renders while browser tab is hidden (saves battery & CPU!)
    const isHidden = Boolean(
      (globalThis as { document?: { hidden?: boolean } }).document?.hidden,
    );
    if (isHidden && !force) {
      this.pendingOnlineHudFlush = true;
      return;
    }

    const activeTeam = this.getActiveTeam();
    const activeWorm = this.getActiveWorm();
    const timerSec = Math.ceil(Math.max(0, this.turnMachine.turnTimer));

    // Allocation-free inline FNV-1a HUD fingerprint (zero closures allocated per call!)
    let h = 2166136261;
    const phase = this.turnMachine.phase;
    for (let i = 0; i < phase.length; i++) h = Math.imul(h ^ phase.charCodeAt(i), 16777619);
    h = Math.imul(h ^ this.turnMachine.turnCount, 16777619);
    h = Math.imul(h ^ this.turnMachine.roundCount, 16777619);
    h = Math.imul(h ^ timerSec, 16777619);
    h = Math.imul(h ^ this.wind, 16777619);
    h = Math.imul(h ^ this.weatherTurnsLeft, 16777619);
    h = Math.imul(h ^ this.combosTriggered, 16777619);
    h = Math.imul(h ^ (Math.ceil(activeWorm?.hp ?? 0) | 0), 16777619);
    // Coarse stamina step (15) in React HUD so walking doesn't trigger 8,500 React re-renders
    // (the smooth 60fps stamina bar is drawn directly on Canvas above the active worm!)
    h = Math.imul(h ^ (Math.floor((activeWorm?.stamina ?? 0) / 15) | 0), 16777619);
    h = Math.imul(h ^ (Math.floor((activeWorm?.evolutionCharge ?? 0) / 5) | 0), 16777619);
    h = Math.imul(
      h ^
        ((activeWorm?.evolved ? 1 : 0) |
          (activeWorm?.heldItemUsed ? 2 : 0) |
          (activeWorm?.botControlled ? 4 : 0) |
          (this.killCamTimer > 0 ? 8 : 0) |
          (this.turnMachine.suddenDeathActive ? 16 : 0) |
          (this.matchSummary ? 32 : 0)),
      16777619,
    );
    const wid = activeWorm?.id ?? '';
    for (let i = 0; i < wid.length; i++) h = Math.imul(h ^ wid.charCodeAt(i), 16777619);
    const selW = activeTeam?.selectedWeapon ?? '';
    for (let i = 0; i < selW.length; i++) h = Math.imul(h ^ selW.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (activeTeam?.grenadeFuse ?? 3), 16777619);
    h = Math.imul(h ^ (activeTeam?.airstrikeDirection ?? 1), 16777619);
    h = Math.imul(h ^ (Math.floor((activeTeam?.legendaryCharge ?? 0) / 5) | 0), 16777619);
    h = Math.imul(h ^ (Math.ceil(activeTeam?.chessClockRemaining ?? -1) | 0), 16777619);
    h = Math.imul(h ^ this.tickerId, 16777619);
    const bTxt = this.bannerText ?? '';
    for (let i = 0; i < bTxt.length; i++) h = Math.imul(h ^ bTxt.charCodeAt(i), 16777619);
    const wth = this.weather;
    for (let i = 0; i < wth.length; i++) h = Math.imul(h ^ wth.charCodeAt(i), 16777619);
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      h = Math.imul(h ^ (w.alive && w.hp > 0 ? Math.ceil(w.hp) : 0), 16777619);
    }

    const sig = String(h >>> 0);
    if (!force && sig === this.lastHudSig) {
      this.pendingOnlineHudFlush = false;
      return;
    }
    this.lastHudSig = sig;
    this.lastOnlineHudEmitAt = nowMs;
    this.pendingOnlineHudFlush = false;
    this.listeners.onHudUpdate(this.getHudSnapshot());
  }

  // ==================== NETWORK SYNC (AUTHORITATIVE SERVER <-> CLIENT) ====================

  private static q1(n: number): number {
    return Math.round(n * 10) / 10;
  }

  private static q3(n: number): number {
    return Math.round(n * 1000) / 1000;
  }

  private static encodeAmmo(ammo: Record<WeaponId, number>): Record<WeaponId, number> {
    const out = {} as Record<WeaponId, number>;
    for (const k in ammo) {
      const v = ammo[k as WeaponId];
      out[k as WeaponId] = v === Infinity ? -1 : v;
    }
    return out;
  }

  private static decodeAmmoInPlace(
    target: Record<WeaponId, number>,
    src: Record<WeaponId, number>,
  ): void {
    for (const k in src) {
      const v = src[k as WeaponId];
      target[k as WeaponId] = v === -1 || v === null || v === undefined ? Infinity : v;
    }
  }

  getNetworkSnapshot(tick: number, updateBaseline: boolean = true): EngineNetworkSnapshot {
    const q1 = GameEngine.q1;
    const q3 = GameEngine.q3;

    const serializedWorms: SerializedWorm[] = this.worms.map((w) => ({
      ...w,
      // Omit unquantized lastShot trajectory from wire snapshots (saves ~18 KB per snapshot!)
      lastShot: undefined,
      hitByWormCounts: undefined,
      x: q1(w.x),
      y: q1(w.y),
      prevX: q1(w.prevX),
      prevY: q1(w.prevY),
      vx: Math.round(w.vx),
      vy: Math.round(w.vy),
      aimAngle: q3(w.aimAngle),
      slopeAngle: q3(w.slopeAngle),
      walkCycle: q1(w.walkCycle),
      hurtTimer: q1(w.hurtTimer),
      chargeRatio: q3(w.chargeRatio),
      airSpinAngle: q3(w.airSpinAngle),
      status: { ...w.status },
      rope: {
        ...w.rope,
        anchorX: q1(w.rope.anchorX),
        anchorY: q1(w.rope.anchorY),
        tipX: q1(w.rope.tipX),
        tipY: q1(w.rope.tipY),
      },
      dig: {
        active: w.dig.active,
        remaining: q1(w.dig.remaining),
        dirX: q3(w.dig.dirX),
        dirY: q3(w.dig.dirY),
      },
    }));

    const snap: EngineNetworkSnapshot = {
      tick,
      terrainVersion: this.terrainVersion,
      elapsedTime: q1(this.elapsedTime),
      phase: this.turnMachine.phase,
      phaseTimer: q1(this.turnMachine.phaseTimer),
      turnTimer: q1(this.turnMachine.turnTimer),
      turnCount: this.turnMachine.turnCount,
      roundCount: this.turnMachine.roundCount,
      suddenDeathActive: this.turnMachine.suddenDeathActive,
      wind: this.wind,
      waterLevel: Math.round(this.waterLevel),
      activeTeamIndex: this.activeTeamIndex,
      activeWormId: this.activeWormId,
      targetCursorX: Math.round(this.targetCursorX),
      targetCursorY: Math.round(this.targetCursorY),
      usingKeyboardTarget: this.usingKeyboardTarget,
      bannerText: this.bannerText,
      bannerColor: this.bannerColor,
      tickerText: this.tickerText,
      tickerId: this.tickerId,
      eventLog: [...this.eventLog],
      killCamTimer: q1(this.killCamTimer),
      activeDyingWormId: this.activeDyingWormId,
      teams: this.teams.map((t) => ({
        ...t,
        lastShot: undefined,
        ammo: GameEngine.encodeAmmo(t.ammo),
        wormIds: [...t.wormIds],
      })),
      worms: serializedWorms,
      projectiles: this.projectiles.map((p) => ({
        ...p,
        x: q1(p.x),
        y: q1(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        rotation: q3(p.rotation),
        fuse: q1(p.fuse),
      })),
      crates: this.crates.map((c) => ({
        ...c,
        x: q1(c.x),
        y: q1(c.y),
        vy: Math.round(c.vy),
        bobPhase: q1(c.bobPhase),
      })),
      speechBubbles: this.speechBubbles.map((b) => ({
        ...b,
        x: q1(b.x),
        y: q1(b.y),
        life: q1(b.life),
      })),
      surfaceZones: this.surfaceZones.zones.map((z) => ({ ...z })),
      weather: this.weather,
      nextWeather: this.nextWeather,
      weatherTurnsLeft: this.weatherTurnsLeft,
      combosTriggered: this.combosTriggered,
      hyperBeam: this.hyperBeam ? { ...this.hyperBeam } : null,
      matchSummary: this.matchSummary,
    };

    if (updateBaseline) {
      this.lastDeltaBaseline = snap;
    }
    return snap;
  }

  /**
   * Produces a compact quantized delta snapshot vs the last broadcast state.
   * Returns null if nothing meaningful changed since the previous broadcast (zero wasted bandwidth!).
   */
  getNetworkDeltaSnapshot(tick: number): EngineDeltaSnapshot | null {
    const prev = this.lastDeltaBaseline;
    if (!prev) {
      this.getNetworkSnapshot(tick);
      return null;
    }

    const q1 = GameEngine.q1;
    const q3 = GameEngine.q3;
    const delta: EngineDeltaSnapshot = {
      d: 1,
      tk: tick,
      et: q1(this.elapsedTime),
    };
    let changed = false;

    if (this.terrainVersion !== prev.terrainVersion) {
      delta.tv = this.terrainVersion;
      prev.terrainVersion = this.terrainVersion;
      changed = true;
    }
    if (this.turnMachine.phase !== prev.phase) {
      delta.ph = this.turnMachine.phase;
      prev.phase = this.turnMachine.phase;
      changed = true;
    }
    // Quantize countdown timers to 0.5s steps (clients tick timers smoothly locally between deltas!)
    const pt = Math.round(this.turnMachine.phaseTimer * 2) / 2;
    if (pt !== prev.phaseTimer) {
      delta.pt = pt;
      prev.phaseTimer = pt;
      changed = true;
    }
    const tt = Math.round(this.turnMachine.turnTimer * 2) / 2;
    if (tt !== prev.turnTimer) {
      delta.tt = tt;
      prev.turnTimer = tt;
      changed = true;
    }
    if (this.turnMachine.turnCount !== prev.turnCount) {
      delta.tc = this.turnMachine.turnCount;
      prev.turnCount = this.turnMachine.turnCount;
      changed = true;
    }
    if (this.turnMachine.roundCount !== prev.roundCount) {
      delta.rc = this.turnMachine.roundCount;
      prev.roundCount = this.turnMachine.roundCount;
      changed = true;
    }
    if (this.turnMachine.suddenDeathActive !== prev.suddenDeathActive) {
      delta.sd = this.turnMachine.suddenDeathActive;
      prev.suddenDeathActive = this.turnMachine.suddenDeathActive;
      changed = true;
    }
    if (this.wind !== prev.wind) {
      delta.wi = this.wind;
      prev.wind = this.wind;
      changed = true;
    }
    const wl = Math.round(this.waterLevel);
    if (wl !== prev.waterLevel) {
      delta.wl = wl;
      prev.waterLevel = wl;
      changed = true;
    }
    if (this.activeTeamIndex !== prev.activeTeamIndex) {
      delta.ati = this.activeTeamIndex;
      prev.activeTeamIndex = this.activeTeamIndex;
      changed = true;
    }
    if (this.activeWormId !== prev.activeWormId) {
      delta.awi = this.activeWormId;
      prev.activeWormId = this.activeWormId;
      changed = true;
    }
    const tcx = Math.round(this.targetCursorX);
    const tcy = Math.round(this.targetCursorY);
    if (tcx !== prev.targetCursorX || tcy !== prev.targetCursorY) {
      delta.tcx = tcx;
      delta.tcy = tcy;
      prev.targetCursorX = tcx;
      prev.targetCursorY = tcy;
      changed = true;
    }
    if (this.usingKeyboardTarget !== prev.usingKeyboardTarget) {
      delta.ukt = this.usingKeyboardTarget;
      prev.usingKeyboardTarget = this.usingKeyboardTarget;
      changed = true;
    }
    if (this.bannerText !== prev.bannerText || this.bannerColor !== prev.bannerColor) {
      delta.bt = this.bannerText;
      delta.bc = this.bannerColor;
      prev.bannerText = this.bannerText;
      prev.bannerColor = this.bannerColor;
      changed = true;
    }
    if (this.tickerId !== prev.tickerId) {
      delta.tx = this.tickerText;
      delta.tid = this.tickerId;
      // Send ALL new eventLog entries added since the previous delta (never drops 2 simultaneous KOs!)
      const addedCount = Math.min(
        this.eventLog.length,
        Math.max(1, this.tickerId - Math.max(prev.tickerId, this.lastDeltaEventLogTickerId)),
      );
      delta.el = this.eventLog.slice(0, addedCount);
      this.lastDeltaEventLogTickerId = this.tickerId;
      prev.tickerText = this.tickerText;
      prev.tickerId = this.tickerId;
      changed = true;
    }
    const kct = q1(this.killCamTimer);
    if (kct !== prev.killCamTimer) {
      delta.kct = kct;
      prev.killCamTimer = kct;
      changed = true;
    }
    if (this.activeDyingWormId !== prev.activeDyingWormId) {
      delta.adw = this.activeDyingWormId;
      prev.activeDyingWormId = this.activeDyingWormId;
      changed = true;
    }

    // Team deltas (only changed fields + ammo only when ammo actually changed!)
    const teamDeltas: CompactTeamDelta[] = [];
    for (let i = 0; i < this.teams.length; i++) {
      const cur = this.teams[i];
      const base = prev.teams[i];
      if (!base) continue;
      const td: CompactTeamDelta = { id: cur.id };
      let tChanged = false;
      if (cur.controller !== base.controller) {
        td.controller = cur.controller;
        base.controller = cur.controller;
        tChanged = true;
      }
      if (cur.selectedWeapon !== base.selectedWeapon) {
        td.selectedWeapon = cur.selectedWeapon;
        base.selectedWeapon = cur.selectedWeapon;
        tChanged = true;
      }
      if (cur.grenadeFuse !== base.grenadeFuse) {
        td.grenadeFuse = cur.grenadeFuse;
        base.grenadeFuse = cur.grenadeFuse;
        tChanged = true;
      }
      if (cur.airstrikeDirection !== base.airstrikeDirection) {
        td.airstrikeDirection = cur.airstrikeDirection;
        base.airstrikeDirection = cur.airstrikeDirection;
        tChanged = true;
      }
      if (cur.turnsTaken !== base.turnsTaken) {
        td.turnsTaken = cur.turnsTaken;
        base.turnsTaken = cur.turnsTaken;
        tChanged = true;
      }
      if (cur.nextWormIndex !== base.nextWormIndex) {
        td.nextWormIndex = cur.nextWormIndex;
        base.nextWormIndex = cur.nextWormIndex;
        tChanged = true;
      }
      const lc = Math.round(cur.legendaryCharge ?? 0);
      if (lc !== Math.round(base.legendaryCharge ?? 0)) {
        td.legendaryCharge = lc;
        base.legendaryCharge = lc;
        tChanged = true;
      }
      if (Boolean(cur.legendaryTriggered) !== Boolean(base.legendaryTriggered)) {
        td.legendaryTriggered = Boolean(cur.legendaryTriggered);
        base.legendaryTriggered = cur.legendaryTriggered;
        tChanged = true;
      }
      const ccr = cur.chessClockRemaining !== undefined ? Math.ceil(cur.chessClockRemaining) : undefined;
      if (ccr !== base.chessClockRemaining) {
        td.chessClockRemaining = ccr;
        base.chessClockRemaining = ccr;
        tChanged = true;
      }
      let ammoChanged = false;
      for (const k in cur.ammo) {
        const enc = cur.ammo[k as WeaponId] === Infinity ? -1 : cur.ammo[k as WeaponId];
        if (enc !== base.ammo[k as WeaponId]) {
          ammoChanged = true;
          break;
        }
      }
      if (ammoChanged) {
        const encAmmo = GameEngine.encodeAmmo(cur.ammo);
        td.ammo = encAmmo;
        base.ammo = encAmmo;
        tChanged = true;
      }
      if (tChanged) {
        teamDeltas.push(td);
        changed = true;
      }
    }
    if (teamDeltas.length > 0) delta.tm = teamDeltas;

    // Worm deltas (only send worms and fields that actually changed!)
    const wormDeltas: CompactWormDelta[] = [];
    for (let i = 0; i < this.worms.length; i++) {
      const cur = this.worms[i];
      const base = prev.worms[i];
      if (!base) continue;
      const wd: CompactWormDelta = { id: cur.id };
      let wChanged = false;

      const x = q1(cur.x);
      const y = q1(cur.y);
      const vx = Math.round(cur.vx);
      const vy = Math.round(cur.vy);
      const a = q3(cur.aimAngle);
      const sl = q3(cur.slopeAngle);
      const wc = q1(cur.walkCycle);
      const ht = q1(cur.hurtTimer);
      const cr = q3(cur.chargeRatio);
      const as = q3(cur.airSpinAngle);

      if (x !== base.x) { wd.x = x; base.x = x; wChanged = true; }
      if (y !== base.y) { wd.y = y; base.y = y; wChanged = true; }
      if (vx !== base.vx) { wd.vx = vx; base.vx = vx; wChanged = true; }
      if (vy !== base.vy) { wd.vy = vy; base.vy = vy; wChanged = true; }
      if (cur.facing !== base.facing) { wd.f = cur.facing; base.facing = cur.facing; wChanged = true; }
      if (a !== base.aimAngle) { wd.a = a; base.aimAngle = a; wChanged = true; }
      if (cur.hp !== base.hp) { wd.hp = cur.hp; base.hp = cur.hp; wChanged = true; }
      if (cur.maxHp !== base.maxHp) { wd.mhp = cur.maxHp; base.maxHp = cur.maxHp; wChanged = true; }
      const stm = Math.round(cur.stamina);
      if (stm !== Math.round(base.stamina)) { wd.stm = stm; base.stamina = stm; wChanged = true; }
      const ev = Math.round(cur.evolutionCharge);
      if (ev !== Math.round(base.evolutionCharge)) { wd.ev = ev; base.evolutionCharge = ev; wChanged = true; }
      if (cur.evolved !== base.evolved) { wd.evd = cur.evolved; base.evolved = cur.evolved; wChanged = true; }
      if (Boolean(cur.heldItemUsed) !== Boolean(base.heldItemUsed)) { wd.hiu = Boolean(cur.heldItemUsed); base.heldItemUsed = cur.heldItemUsed; wChanged = true; }
      if (cur.grudgeTargetWormId !== base.grudgeTargetWormId) { wd.grg = cur.grudgeTargetWormId ?? ''; base.grudgeTargetWormId = cur.grudgeTargetWormId; wChanged = true; }
      if (Boolean(cur.aimedAt) !== Boolean(base.aimedAt)) { wd.aim = Boolean(cur.aimedAt); base.aimedAt = cur.aimedAt; wChanged = true; }
      if (cur.alive !== base.alive) { wd.al = cur.alive; base.alive = cur.alive; wChanged = true; }
      if (cur.drowned !== base.drowned) { wd.dr = cur.drowned; base.drowned = cur.drowned; wChanged = true; }
      if (cur.grounded !== base.grounded) { wd.gr = cur.grounded; base.grounded = cur.grounded; wChanged = true; }
      if (cur.tumbling !== base.tumbling) { wd.tu = cur.tumbling; base.tumbling = cur.tumbling; wChanged = true; }
      if (cur.skidding !== base.skidding) { wd.sk = cur.skidding; base.skidding = cur.skidding; wChanged = true; }
      if (sl !== base.slopeAngle) { wd.sl = sl; base.slopeAngle = sl; wChanged = true; }
      if (wc !== base.walkCycle) { wd.wc = wc; base.walkCycle = wc; wChanged = true; }
      if (cur.animState !== base.animState) { wd.an = cur.animState; base.animState = cur.animState; wChanged = true; }
      if (ht !== base.hurtTimer) { wd.ht = ht; base.hurtTimer = ht; wChanged = true; }
      if (cur.isCharging !== base.isCharging) { wd.ch = cur.isCharging; base.isCharging = cur.isCharging; wChanged = true; }
      if (cr !== base.chargeRatio) { wd.cr = cr; base.chargeRatio = cr; wChanged = true; }
      if (as !== base.airSpinAngle) { wd.as = as; base.airSpinAngle = as; wChanged = true; }
      if (cur.name !== base.name) { wd.nm = cur.name; base.name = cur.name; wChanged = true; }
      if (cur.ownerName !== base.ownerName) { wd.on = cur.ownerName ?? ''; base.ownerName = cur.ownerName; wChanged = true; }
      if (cur.ownerPlayerId !== base.ownerPlayerId) { wd.op = cur.ownerPlayerId ?? ''; base.ownerPlayerId = cur.ownerPlayerId; wChanged = true; }
      if (Boolean(cur.botControlled) !== Boolean(base.botControlled)) {
        wd.bc = Boolean(cur.botControlled);
        base.botControlled = cur.botControlled;
        wChanged = true;
      }
      if (Boolean(cur.disconnected) !== Boolean(base.disconnected)) {
        wd.dc = Boolean(cur.disconnected);
        base.disconnected = cur.disconnected;
        wChanged = true;
      }
      if (cur.dyingPhase !== base.dyingPhase) {
        wd.dp = cur.dyingPhase;
        base.dyingPhase = cur.dyingPhase;
        wChanged = true;
      }
      const dyt = cur.dyingTimer !== undefined ? q1(cur.dyingTimer) : undefined;
      if (dyt !== base.dyingTimer) {
        wd.dt = dyt;
        base.dyingTimer = dyt;
        wChanged = true;
      }
      if (
        cur.status.burnTurns !== base.status.burnTurns ||
        cur.status.poisonTurns !== base.status.poisonTurns ||
        cur.status.paralyzeTurns !== base.status.paralyzeTurns
      ) {
        wd.st = { ...cur.status };
        base.status = { ...cur.status };
        wChanged = true;
      }
      if (cur.rope.active || base.rope.active) {
        const rp = {
          ...cur.rope,
          anchorX: q1(cur.rope.anchorX),
          anchorY: q1(cur.rope.anchorY),
          tipX: q1(cur.rope.tipX),
          tipY: q1(cur.rope.tipY),
        };
        wd.rp = rp;
        base.rope = rp;
        wChanged = true;
      }
      if (cur.dig.active || base.dig.active) {
        const dg = {
          active: cur.dig.active,
          remaining: q1(cur.dig.remaining),
          dirX: q3(cur.dig.dirX),
          dirY: q3(cur.dig.dirY),
        };
        wd.dg = dg;
        base.dig = dg;
        wChanged = true;
      }
      if (!cur.alive && cur.tombstoneX !== undefined && cur.tombstoneY !== undefined) {
        const tx = q1(cur.tombstoneX);
        const ty = q1(cur.tombstoneY);
        const ta = q3(cur.tombstoneAngle ?? 0);
        if (tx !== base.tombstoneX || ty !== base.tombstoneY || ta !== base.tombstoneAngle) {
          wd.tx = tx;
          wd.ty = ty;
          wd.ta = ta;
          base.tombstoneX = tx;
          base.tombstoneY = ty;
          base.tombstoneAngle = ta;
          wChanged = true;
        }
      }

      if (wChanged) {
        wormDeltas.push(wd);
        changed = true;
      }
    }
    if (wormDeltas.length > 0) delta.w = wormDeltas;

    // Projectiles (only send when count or quantized positions/fuse actually changed!)
    let projDirty = this.projectiles.length !== prev.projectiles.length;
    if (!projDirty && this.projectiles.length > 0) {
      for (let i = 0; i < this.projectiles.length; i++) {
        const p = this.projectiles[i];
        const b = prev.projectiles[i];
        if (
          !b ||
          p.id !== b.id ||
          q1(p.x) !== b.x ||
          q1(p.y) !== b.y ||
          q1(p.fuse) !== b.fuse ||
          p.stuck !== b.stuck
        ) {
          projDirty = true;
          break;
        }
      }
    }
    if (projDirty) {
      delta.pr = this.projectiles.map((p) => ({
        ...p,
        x: q1(p.x),
        y: q1(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        rotation: q3(p.rotation),
        fuse: q1(p.fuse),
      }));
      prev.projectiles = delta.pr;
      changed = true;
    }

    // Crates (send only when falling/triggered or count changed)
    let cratesDirty = this.crates.length !== prev.crates.length;
    if (!cratesDirty) {
      for (let i = 0; i < this.crates.length; i++) {
        const c = this.crates[i];
        const b = prev.crates[i];
        if (
          !b ||
          c.id !== b.id ||
          q1(c.x) !== b.x ||
          q1(c.y) !== b.y ||
          c.grounded !== b.grounded ||
          c.mineArmed !== b.mineArmed ||
          c.mineTriggered !== b.mineTriggered
        ) {
          cratesDirty = true;
          break;
        }
      }
    }
    if (cratesDirty) {
      delta.cr = this.crates.map((c) => ({
        ...c,
        x: q1(c.x),
        y: q1(c.y),
        vy: Math.round(c.vy),
        bobPhase: q1(c.bobPhase),
      }));
      prev.crates = delta.cr;
      changed = true;
    }

    // Speech bubbles (send only when actually added, moved, updated, or removed!)
    let bubblesDirty = this.speechBubbles.length !== prev.speechBubbles.length;
    if (!bubblesDirty) {
      for (let i = 0; i < this.speechBubbles.length; i++) {
        const b = this.speechBubbles[i];
        const pb = prev.speechBubbles[i];
        if (
          b.id !== pb.id ||
          q1(b.x) !== pb.x ||
          q1(b.y) !== pb.y ||
          q1(b.life) !== pb.life
        ) {
          bubblesDirty = true;
          break;
        }
      }
    }
    if (bubblesDirty) {
      delta.sb = this.speechBubbles.map((b) => ({
        ...b,
        x: q1(b.x),
        y: q1(b.y),
        life: q1(b.life),
      }));
      prev.speechBubbles = delta.sb;
      changed = true;
    }

    // Weather & SurfaceZones delta sync
    if (this.weather !== prev.weather) { delta.wth = this.weather; prev.weather = this.weather; changed = true; }
    if (this.nextWeather !== prev.nextWeather) { delta.nwth = this.nextWeather; prev.nextWeather = this.nextWeather; changed = true; }
    if (this.weatherTurnsLeft !== prev.weatherTurnsLeft) { delta.wtl = this.weatherTurnsLeft; prev.weatherTurnsLeft = this.weatherTurnsLeft; changed = true; }
    if (this.combosTriggered !== prev.combosTriggered) { delta.cmb = this.combosTriggered; prev.combosTriggered = this.combosTriggered; changed = true; }
    const prevZones = prev.surfaceZones ?? [];
    let zonesDirty = this.surfaceZones.zones.length !== prevZones.length;
    if (!zonesDirty) {
      for (let i = 0; i < this.surfaceZones.zones.length; i++) {
        const z = this.surfaceZones.zones[i];
        const pz = prevZones[i];
        if (z.id !== pz.id || z.kind !== pz.kind || z.radius !== pz.radius || z.turnsRemaining !== pz.turnsRemaining || z.grown !== pz.grown) {
          zonesDirty = true;
          break;
        }
      }
    }
    if (zonesDirty) {
      delta.sz = this.surfaceZones.zones.map((z) => ({ ...z }));
      prev.surfaceZones = delta.sz;
      changed = true;
    }

    // HyperBeam
    if (this.hyperBeam !== null || prev.hyperBeam !== null) {
      delta.hb = this.hyperBeam ? { ...this.hyperBeam } : null;
      prev.hyperBeam = delta.hb;
      changed = true;
    }

    // Active falling terrain chunks (authoritative server coordinates so clients never drift!)
    if (this.fallingChunks.length > 0) {
      delta.fc = this.fallingChunks.map((c) => ({
        id: c.id,
        x: Math.round(c.x),
        y: Math.round(c.y),
        a: q3(c.angle),
        w: c.width,
        h: c.height,
        m: c.dominantMaterial,
      }));
      this.lastDeltaHadFallingChunks = true;
      changed = true;
    } else if (this.lastDeltaHadFallingChunks) {
      delta.fc = [];
      this.lastDeltaHadFallingChunks = false;
      changed = true;
    }

    // MatchSummary
    if (this.matchSummary !== prev.matchSummary) {
      delta.ms = this.matchSummary;
      prev.matchSummary = this.matchSummary;
      changed = true;
    }

    if (!changed) return null;
    prev.tick = tick;
    return delta;
  }

  private updateRemoteJitterBuffer(serverElapsedTime: number): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.lastSnapshotReceivedAt > 0) {
      const arrivalDt = (now - this.lastSnapshotReceivedAt) / 1000;
      // Only sample true consecutive 20Hz packets (ignore idle skipped-delta gaps > 95ms so EMA never inflates!)
      if (arrivalDt >= 0.025 && arrivalDt <= 0.095) {
        this.remoteSnapshotInterval = Math.max(
          0.045,
          Math.min(0.085, this.remoteSnapshotInterval * 0.85 + arrivalDt * 0.15),
        );
      }
    }
    this.lastSnapshotReceivedAt = now;
    this.remoteInterpolateElapsed = 0;

    // Smoothly correct elapsedTime only on large drift so water waves & breathing never stutter!
    const drift = serverElapsedTime - this.elapsedTime;
    if (Math.abs(drift) > 0.35 || this.elapsedTime === 0) {
      this.elapsedTime = serverElapsedTime;
    } else {
      this.elapsedTime += drift * 0.12;
    }
  }

  applyWireSync(sync: WireStateSync): void {
    if ('d' in sync && sync.d === 1) {
      this.applyNetworkDelta(sync);
    } else {
      this.applyNetworkSnapshot(sync as EngineNetworkSnapshot);
    }
  }

  applyNetworkSnapshot(snap: EngineNetworkSnapshot): void {
    const alpha = this.renderAlpha;
    this.updateRemoteJitterBuffer(snap.elapsedTime);

    this.turnMachine.phase = snap.phase;
    this.turnMachine.phaseTimer = snap.phaseTimer;
    this.turnMachine.turnTimer = snap.turnTimer;
    this.turnMachine.turnCount = snap.turnCount;
    this.turnMachine.roundCount = snap.roundCount;
    this.turnMachine.suddenDeathActive = snap.suddenDeathActive;
    this.wind = snap.wind;
    this.waterLevel = snap.waterLevel;
    this.activeTeamIndex = snap.activeTeamIndex;
    this.activeWormId = snap.activeWormId;
    this.activeWormCache = undefined;
    this.targetCursorX = snap.targetCursorX;
    this.targetCursorY = snap.targetCursorY;
    this.usingKeyboardTarget = snap.usingKeyboardTarget;
    this.bannerText = snap.bannerText;
    this.bannerColor = snap.bannerColor;
    this.tickerText = snap.tickerText;
    this.tickerId = snap.tickerId;
    this.eventLog.length = 0;
    for (let i = 0; i < snap.eventLog.length; i++) this.eventLog.push(snap.eventLog[i]);
    this.killCamTimer = snap.killCamTimer;
    this.activeDyingWormId = snap.activeDyingWormId;
    this.matchSummary = snap.matchSummary;

    // Mutate teams in-place when structure matches (zero GC churn!)
    if (this.teams.length === snap.teams.length) {
      for (let i = 0; i < snap.teams.length; i++) {
        const src = snap.teams[i];
        const dst = this.teams[i];
        dst.id = src.id;
        dst.name = src.name;
        dst.color = src.color;
        dst.controller = src.controller;
        dst.selectedWeapon = src.selectedWeapon;
        dst.grenadeFuse = src.grenadeFuse;
        dst.airstrikeDirection = src.airstrikeDirection;
        dst.turnsTaken = src.turnsTaken;
        dst.nextWormIndex = src.nextWormIndex;
        dst.legendaryCharge = src.legendaryCharge;
        dst.legendaryTriggered = src.legendaryTriggered;
        dst.chessClockRemaining = src.chessClockRemaining;
        GameEngine.decodeAmmoInPlace(dst.ammo, src.ammo);
        dst.wormIds = src.wormIds;
        this.teamById.set(dst.id, dst);
      }
    } else {
      this.teamById.clear();
      this.teams = snap.teams.map((t) => {
        const decoded = createInitialAmmo();
        GameEngine.decodeAmmoInPlace(decoded, t.ammo);
        const created: TeamState = { ...t, ammo: decoded, wormIds: [...t.wormIds] };
        this.teamById.set(created.id, created);
        return created;
      });
    }

    // Mutate worms in-place using the EXACT same reconciliation rules as deltas (no jumps on match_init!)
    const clampedSnapAlpha = Math.min(1, alpha);
    if (this.worms.length === snap.worms.length && this.wormById.size === snap.worms.length) {
      for (let i = 0; i < snap.worms.length; i++) {
        const sw = snap.worms[i];
        const dst = this.wormById.get(sw.id);
        if (!dst) continue;
        const curDrawX = dst.prevX + (dst.x - dst.prevX) * clampedSnapAlpha;
        const curDrawY = dst.prevY + (dst.y - dst.prevY) * clampedSnapAlpha;
        const isLocalActive =
          this.localPlayerId !== null &&
          dst.id === this.activeWormId &&
          dst.ownerPlayerId === this.localPlayerId &&
          !sw.botControlled &&
          (this.turnMachine.phase === 'PLAYER_CONTROL' || this.turnMachine.phase === 'RETREAT') &&
          sw.grounded;

        const prevLastShot = dst.lastShot;
        dst.vx = sw.vx;
        dst.vy = sw.vy;
        if (!(isLocalActive && (this.input.left || this.input.right))) dst.facing = sw.facing;
        if (isLocalActive && (this.input.up || this.input.down)) {
          dst.aimAngle = dst.aimAngle + (sw.aimAngle - dst.aimAngle) * 0.25;
        } else {
          dst.aimAngle = sw.aimAngle;
        }
        dst.hp = sw.hp;
        dst.maxHp = sw.maxHp;
        dst.alive = sw.alive;
        dst.drowned = sw.drowned;
        dst.grounded = sw.grounded;
        dst.tumbling = sw.tumbling;
        dst.skidding = sw.skidding;
        dst.slopeAngle = sw.slopeAngle;
        dst.walkCycle = sw.walkCycle;
        dst.animState = sw.animState;
        dst.hurtTimer = sw.hurtTimer;
        if (!(isLocalActive && this.input.fireHeld)) {
          dst.isCharging = sw.isCharging;
          dst.chargeRatio = sw.chargeRatio;
        }
        dst.airSpinAngle = sw.airSpinAngle;
        dst.name = sw.name;
        dst.ownerName = sw.ownerName;
        dst.ownerPlayerId = sw.ownerPlayerId;
        dst.botControlled = sw.botControlled;
        dst.disconnected = sw.disconnected;
        dst.dyingPhase = sw.dyingPhase;
        dst.dyingTimer = sw.dyingTimer;
        dst.stamina = sw.stamina;
        dst.maxStamina = sw.maxStamina;
        dst.evolutionCharge = sw.evolutionCharge;
        dst.evolved = sw.evolved;
        dst.heldItem = sw.heldItem;
        dst.heldItemUsed = sw.heldItemUsed;
        dst.grudgeTargetWormId = sw.grudgeTargetWormId;
        dst.aimedAt = sw.aimedAt;
        dst.tombstoneX = sw.tombstoneX;
        dst.tombstoneY = sw.tombstoneY;
        dst.tombstoneAngle = sw.tombstoneAngle;
        dst.status = sw.status;
        dst.rope = sw.rope;
        dst.lastShot = prevLastShot;
        dst.dig.active = sw.dig.active;
        dst.dig.remaining = sw.dig.remaining;
        dst.dig.dirX = sw.dig.dirX;
        dst.dig.dirY = sw.dig.dirY;

        this.reconcileWormPosition(dst, sw.x, sw.y, isLocalActive, curDrawX, curDrawY);
      }
    } else {
      this.wormById.clear();
      this.worms = snap.worms.map((sw) => {
        const w: WormEntity = {
          ...sw,
          prevX: sw.x,
          prevY: sw.y,
          status: { ...sw.status },
          rope: { ...sw.rope },
          dig: {
            active: sw.dig.active,
            remaining: sw.dig.remaining,
            dirX: sw.dig.dirX,
            dirY: sw.dig.dirY,
            hitWormIds: new Set<string>(),
          },
        };
        this.wormById.set(w.id, w);
        return w;
      });
    }

    this.applyProjectilesInPlace(snap.projectiles, clampedSnapAlpha);
    this.applyCratesInPlace(snap.crates, clampedSnapAlpha);
    this.applySpeechBubblesInPlace(snap.speechBubbles, clampedSnapAlpha);
    if (snap.surfaceZones !== undefined) this.surfaceZones.zones = snap.surfaceZones.map((z) => ({ ...z }));
    if (snap.weather !== undefined) this.weather = snap.weather;
    if (snap.nextWeather !== undefined) this.nextWeather = snap.nextWeather;
    if (snap.weatherTurnsLeft !== undefined) this.weatherTurnsLeft = snap.weatherTurnsLeft;
    if (snap.combosTriggered !== undefined) this.combosTriggered = snap.combosTriggered;
    this.hyperBeam = snap.hyperBeam;

    this.emitHudSnapshot(false);
  }

  applyNetworkDelta(delta: EngineDeltaSnapshot): void {
    const alpha = this.renderAlpha;
    this.updateRemoteJitterBuffer(delta.et);

    if (delta.ph !== undefined) this.turnMachine.phase = delta.ph;
    if (delta.pt !== undefined) this.turnMachine.phaseTimer = delta.pt;
    if (delta.tt !== undefined) this.turnMachine.turnTimer = delta.tt;
    if (delta.tc !== undefined) this.turnMachine.turnCount = delta.tc;
    if (delta.rc !== undefined) this.turnMachine.roundCount = delta.rc;
    if (delta.sd !== undefined) this.turnMachine.suddenDeathActive = delta.sd;
    if (delta.wi !== undefined) this.wind = delta.wi;
    if (delta.wl !== undefined) this.waterLevel = delta.wl;
    if (delta.ati !== undefined) this.activeTeamIndex = delta.ati;
    if (delta.awi !== undefined) {
      this.activeWormId = delta.awi;
      this.activeWormCache = undefined;
    }
    if (delta.tcx !== undefined) this.targetCursorX = delta.tcx;
    if (delta.tcy !== undefined) this.targetCursorY = delta.tcy;
    if (delta.ukt !== undefined) this.usingKeyboardTarget = delta.ukt;
    if (delta.bt !== undefined) this.bannerText = delta.bt;
    if (delta.bc !== undefined) this.bannerColor = delta.bc;
    if (delta.tid !== undefined) {
      this.tickerId = delta.tid;
      if (delta.tx !== undefined) this.tickerText = delta.tx;
      if (delta.el !== undefined && delta.el.length > 0) {
        // Prepend all newly received log entries in chronological order (newest first in eventLog)
        for (let i = delta.el.length - 1; i >= 0; i--) {
          const line = delta.el[i];
          if (this.eventLog[0] !== line) {
            this.eventLog.unshift(line);
            if (this.eventLog.length > 8) this.eventLog.pop();
          }
        }
      }
    }
    if (delta.kct !== undefined) this.killCamTimer = delta.kct;
    if (delta.adw !== undefined) this.activeDyingWormId = delta.adw;
    if (delta.ms !== undefined) this.matchSummary = delta.ms;

    if (delta.tm) {
      for (let i = 0; i < delta.tm.length; i++) {
        const td = delta.tm[i];
        const team = this.teamById.get(td.id);
        if (!team) continue;
        if (td.controller !== undefined) team.controller = td.controller;
        if (td.selectedWeapon !== undefined) team.selectedWeapon = td.selectedWeapon;
        if (td.grenadeFuse !== undefined) team.grenadeFuse = td.grenadeFuse;
        if (td.airstrikeDirection !== undefined) team.airstrikeDirection = td.airstrikeDirection;
        if (td.turnsTaken !== undefined) team.turnsTaken = td.turnsTaken;
        if (td.nextWormIndex !== undefined) team.nextWormIndex = td.nextWormIndex;
        if (td.ammo !== undefined) GameEngine.decodeAmmoInPlace(team.ammo, td.ammo);
        if (td.legendaryCharge !== undefined) team.legendaryCharge = td.legendaryCharge;
        if (td.legendaryTriggered !== undefined) team.legendaryTriggered = td.legendaryTriggered;
        if (td.chessClockRemaining !== undefined) team.chessClockRemaining = td.chessClockRemaining;
      }
    }

    // Snapshot currently rendered coordinates for ALL worms before applying delta
    const clampedAlpha = Math.min(1, alpha);
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      w.prevX = w.prevX + (w.x - w.prevX) * clampedAlpha;
      w.prevY = w.prevY + (w.y - w.prevY) * clampedAlpha;
    }

    if (delta.w) {
      for (let i = 0; i < delta.w.length; i++) {
        const wd = delta.w[i];
        const dst = this.wormById.get(wd.id);
        if (!dst) continue;
        const curDrawX = dst.prevX;
        const curDrawY = dst.prevY;
        const isLocalActive =
          this.localPlayerId !== null &&
          dst.id === this.activeWormId &&
          dst.ownerPlayerId === this.localPlayerId &&
          !dst.botControlled &&
          (this.turnMachine.phase === 'PLAYER_CONTROL' || this.turnMachine.phase === 'RETREAT') &&
          dst.grounded;

        if (wd.x !== undefined || wd.y !== undefined) {
          const nextX = wd.x ?? dst.x;
          const nextY = wd.y ?? dst.y;
          this.reconcileWormPosition(dst, nextX, nextY, isLocalActive, curDrawX, curDrawY);
        }
        if (wd.vx !== undefined) dst.vx = wd.vx;
        if (wd.vy !== undefined) dst.vy = wd.vy;
        if (wd.f !== undefined && !(isLocalActive && (this.input.left || this.input.right))) {
          dst.facing = wd.f;
        }
        if (wd.a !== undefined && !(isLocalActive && (this.input.up || this.input.down))) {
          dst.aimAngle = wd.a;
        }
        if (wd.hp !== undefined) dst.hp = wd.hp;
        if (wd.mhp !== undefined) dst.maxHp = wd.mhp;
        if (wd.stm !== undefined) dst.stamina = wd.stm;
        if (wd.ev !== undefined) dst.evolutionCharge = wd.ev;
        if (wd.evd !== undefined) dst.evolved = wd.evd;
        if (wd.hiu !== undefined) dst.heldItemUsed = wd.hiu;
        if (wd.grg !== undefined) dst.grudgeTargetWormId = wd.grg || undefined;
        if (wd.aim !== undefined) dst.aimedAt = wd.aim;
        if (wd.al !== undefined) dst.alive = wd.al;
        if (wd.dr !== undefined) dst.drowned = wd.dr;
        if (wd.gr !== undefined) dst.grounded = wd.gr;
        if (wd.tu !== undefined) dst.tumbling = wd.tu;
        if (wd.sk !== undefined) dst.skidding = wd.sk;
        if (wd.sl !== undefined) dst.slopeAngle = wd.sl;
        if (wd.wc !== undefined) dst.walkCycle = wd.wc;
        if (wd.an !== undefined) dst.animState = wd.an;
        if (wd.ht !== undefined) dst.hurtTimer = wd.ht;
        if (wd.ch !== undefined && !(isLocalActive && this.input.fireHeld)) dst.isCharging = wd.ch;
        if (wd.cr !== undefined && !(isLocalActive && this.input.fireHeld)) dst.chargeRatio = wd.cr;
        if (wd.as !== undefined) dst.airSpinAngle = wd.as;
        if (wd.nm !== undefined) dst.name = wd.nm;
        if (wd.on !== undefined) dst.ownerName = wd.on || undefined;
        if (wd.op !== undefined) dst.ownerPlayerId = wd.op || undefined;
        if (wd.bc !== undefined) dst.botControlled = wd.bc;
        if (wd.dc !== undefined) dst.disconnected = wd.dc;
        if (wd.dp !== undefined) dst.dyingPhase = wd.dp;
        if (wd.dt !== undefined) dst.dyingTimer = wd.dt;
        if (wd.st !== undefined) dst.status = wd.st;
        if (wd.rp !== undefined) dst.rope = wd.rp;
        if (wd.dg !== undefined) {
          dst.dig.active = wd.dg.active;
          dst.dig.remaining = wd.dg.remaining;
          dst.dig.dirX = wd.dg.dirX;
          dst.dig.dirY = wd.dg.dirY;
        }
        if (wd.tx !== undefined) dst.tombstoneX = wd.tx;
        if (wd.ty !== undefined) dst.tombstoneY = wd.ty;
        if (wd.ta !== undefined) dst.tombstoneAngle = wd.ta;
      }
    }

    if (delta.pr !== undefined) {
      this.applyProjectilesInPlace(delta.pr, clampedAlpha);
    }
    if (delta.cr !== undefined) {
      this.applyCratesInPlace(delta.cr, clampedAlpha);
    }
    if (delta.sb !== undefined) {
      this.applySpeechBubblesInPlace(delta.sb, clampedAlpha);
    }
    if (delta.sz !== undefined) this.surfaceZones.zones = delta.sz.map((z) => ({ ...z }));
    if (delta.wth !== undefined) this.weather = delta.wth;
    if (delta.nwth !== undefined) this.nextWeather = delta.nwth;
    if (delta.wtl !== undefined) this.weatherTurnsLeft = delta.wtl;
    if (delta.cmb !== undefined) this.combosTriggered = delta.cmb;
    if (delta.hb !== undefined) this.hyperBeam = delta.hb;
    if (delta.fc !== undefined) {
      // Sync authoritative falling chunks from server (clients render them without diverging!)
      const existingById = new Map<string, FallingTerrainChunk>();
      for (let i = 0; i < this.fallingChunks.length; i++) {
        existingById.set(this.fallingChunks[i].id, this.fallingChunks[i]);
      }
      const nextChunks: FallingTerrainChunk[] = [];
      for (let i = 0; i < delta.fc.length; i++) {
        const fc = delta.fc[i];
        const prev = existingById.get(fc.id);
        if (prev) {
          prev.prevX = prev.x;
          prev.prevY = prev.y;
          prev.x = fc.x;
          prev.y = fc.y;
          prev.angle = fc.a;
          nextChunks.push(prev);
        } else {
          const synthetic: FallingTerrainChunk = {
            id: fc.id,
            originX: Math.round(fc.x - fc.w * 0.5),
            originY: Math.round(fc.y - fc.h * 0.5),
            x: fc.x,
            y: fc.y,
            prevX: fc.x,
            prevY: fc.y,
            vx: 0,
            vy: 0,
            angle: fc.a,
            vAngle: 0,
            width: fc.w,
            height: fc.h,
            pixelCount: Math.max(40, Math.round(fc.w * fc.h * 0.65)),
            dominantMaterial: fc.m,
            pixels: new Uint8Array(0),
            age: 0,
            alive: true,
          };
          nextChunks.push(synthetic);
        }
      }
      for (const old of existingById.values()) {
        if (!nextChunks.includes(old)) {
          this.listeners.onTerrainChunkLanded?.(old, false);
        }
      }
      this.fallingChunks = nextChunks;
    }

    this.emitHudSnapshot(false);
  }

  /**
   * Unified position reconciliation shared by BOTH full snapshots and 20Hz deltas:
   * faster convergence (28% X / 45% Y) while walking so local worm never drifts 42px from server!
   */
  private reconcileWormPosition(
    dst: WormEntity,
    nextX: number,
    nextY: number,
    isLocalActive: boolean,
    curDrawX: number,
    curDrawY: number,
  ): void {
    const jumpDist = Math.hypot(nextX - curDrawX, nextY - curDrawY);
    if (isLocalActive && (this.input.left || this.input.right)) {
      if (jumpDist < 24) {
        dst.x = curDrawX + (nextX - curDrawX) * 0.28;
        dst.y = curDrawY + (nextY - curDrawY) * 0.45;
        dst.prevX = dst.x;
        dst.prevY = dst.y;
      } else if (jumpDist < 85) {
        dst.x = curDrawX + (nextX - curDrawX) * 0.5;
        dst.y = curDrawY + (nextY - curDrawY) * 0.65;
        dst.prevX = dst.x;
        dst.prevY = dst.y;
      } else {
        dst.x = nextX;
        dst.y = nextY;
        dst.prevX = nextX;
        dst.prevY = nextY;
      }
    } else {
      dst.x = nextX;
      dst.y = nextY;
      dst.prevX = jumpDist < 160 ? curDrawX : nextX;
      dst.prevY = jumpDist < 160 ? curDrawY : nextY;
    }
  }

  private applyProjectilesInPlace(incoming: ProjectileEntity[], alpha: number): void {
    const prevMap = this.prevProjMap;
    prevMap.clear();
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      const curX = p.prevX !== undefined ? p.prevX + (p.x - p.prevX) * alpha : p.x;
      const curY = p.prevY !== undefined ? p.prevY + (p.y - p.prevY) * alpha : p.y;
      prevMap.set(p.id, { x: curX, y: curY });
    }
    for (let i = 0; i < incoming.length; i++) {
      const sp = incoming[i];
      const prev = prevMap.get(sp.id);
      const jumpDist = prev ? Math.hypot(sp.x - prev.x, sp.y - prev.y) : 9999;
      sp.prevX = prev && jumpDist < 220 ? prev.x : sp.x;
      sp.prevY = prev && jumpDist < 220 ? prev.y : sp.y;
    }

    // Restore Ghost Shot (Tiro Fantasma) in online mode locally without sending 18 KB trajectories on the wire!
    if (this.remoteControlled && incoming.length > 0) {
      const lead = incoming[0];
      const ownerWorm = this.wormById.get(lead.ownerWormId);
      const ownerTeam = this.teamById.get(lead.ownerTeamId);
      if (ownerWorm && ownerTeam) {
        if (this.remoteGhostProjId !== lead.id) {
          this.remoteGhostProjId = lead.id;
          this.remoteGhostSampleTick = 0;
          const rec = {
            weaponId: lead.weaponId,
            points: [{ x: lead.x, y: lead.y }],
            impactX: lead.x,
            impactY: lead.y,
          };
          ownerWorm.lastShot = rec;
          ownerTeam.lastShot = rec;
        } else if (ownerWorm.lastShot) {
          this.remoteGhostSampleTick++;
          ownerWorm.lastShot.impactX = lead.x;
          ownerWorm.lastShot.impactY = lead.y;
          if (ownerWorm.lastShot.points.length < 48 && this.remoteGhostSampleTick % 2 === 0) {
            ownerWorm.lastShot.points.push({ x: lead.x, y: lead.y });
          }
        }
      }
    } else if (incoming.length === 0) {
      this.remoteGhostProjId = null;
    }

    this.projectiles = incoming;
  }

  private applyCratesInPlace(incoming: CrateEntity[], alpha: number): void {
    const prevMap = this.prevCrateMap;
    prevMap.clear();
    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      const curX = c.prevX !== undefined ? c.prevX + (c.x - c.prevX) * alpha : c.x;
      const curY = c.prevY !== undefined ? c.prevY + (c.y - c.prevY) * alpha : c.y;
      prevMap.set(c.id, { x: curX, y: curY });
    }
    for (let i = 0; i < incoming.length; i++) {
      const sc = incoming[i];
      const prev = prevMap.get(sc.id);
      const jumpDist = prev ? Math.hypot(sc.x - prev.x, sc.y - prev.y) : 9999;
      sc.prevX = prev && jumpDist < 180 ? prev.x : sc.x;
      sc.prevY = prev && jumpDist < 180 ? prev.y : sc.y;
    }
    this.crates = incoming;
  }

  private applySpeechBubblesInPlace(incoming: SpeechBubbleEntity[], alpha: number): void {
    const prevMap = this.prevBubbleMap;
    prevMap.clear();
    for (let i = 0; i < this.speechBubbles.length; i++) {
      const b = this.speechBubbles[i];
      const curX = b.prevX !== undefined ? b.prevX + (b.x - b.prevX) * alpha : b.x;
      const curY = b.prevY !== undefined ? b.prevY + (b.y - b.prevY) * alpha : b.y;
      prevMap.set(b.id, { x: curX, y: curY });
    }
    for (let i = 0; i < incoming.length; i++) {
      const sb = incoming[i];
      const prev = prevMap.get(sb.id);
      const jumpDist = prev ? Math.hypot(sb.x - prev.x, sb.y - prev.y) : 9999;
      sb.prevX = prev && jumpDist < 180 ? prev.x : sb.x;
      sb.prevY = prev && jumpDist < 180 ? prev.y : sb.y;
    }
    this.speechBubbles = incoming;
  }

  private spawnDetachedChunksFromBlast(cx: number, cy: number, blastRadius: number): void {
    const maxCells = this.config.topography === 'floating' ? 220 : 360;
    const detached = this.terrain.extractDetachedChunks(cx, cy, blastRadius, maxCells, 8);
    if (detached.length === 0) return;
    this.emitEvent({ type: 'terrain_collapse', x: cx, y: cy, value: detached.length });

    for (let i = 0; i < detached.length; i++) {
      const d = detached[i];
      // Repaint the detached chunk's exact dirty rect immediately from mask.data (no ghost terrain!)
      this.listeners.onTerrainRegionDirty?.(
        {
          minX: d.minX - 4,
          minY: d.minY - 4,
          maxX: d.minX + d.width + 4,
          maxY: d.minY + d.height + 4,
        },
        false,
      );

      // Wake any worms standing on top of this newly detached slab so they drop cleanly instead of hovering!
      for (let wIdx = 0; wIdx < this.worms.length; wIdx++) {
        const w = this.worms[wIdx];
        if (!w.alive) continue;
        if (
          w.x >= d.minX - WORM_HALF_W &&
          w.x <= d.minX + d.width + WORM_HALF_W &&
          w.y + WORM_HALF_H >= d.minY - 8 &&
          w.y - WORM_HALF_H <= d.minY + d.height + 8
        ) {
          w.grounded = false;
        }
      }

      const centerX = d.minX + d.width * 0.5;
      const centerY = d.minY + d.height * 0.5;
      const dx = centerX - cx;
      const pushX = Math.max(-65, Math.min(65, dx * 0.38));
      const chunk: FallingTerrainChunk = {
        id: this.nextId('chunk'),
        originX: d.minX,
        originY: d.minY,
        x: centerX,
        y: centerY,
        prevX: centerX,
        prevY: centerY,
        vx: pushX,
        vy: -24 - (i % 2) * 14,
        angle: 0,
        vAngle: (dx >= 0 ? 1 : -1) * Math.min(0.65, 0.18 + 8 / Math.max(24, d.width)),
        width: d.width,
        height: d.height,
        pixelCount: d.pixelCount,
        dominantMaterial: d.dominantMaterial,
        pixels: d.pixels,
        age: 0,
        alive: true,
      };
      this.fallingChunks.push(chunk);
      this.listeners.onTerrainChunkDetached?.(chunk);
    }
    this.surfaceZones.pruneUnsupportedZones(this.terrain, this.waterLevel);
  }

  private unstuckWormsInRect(minX: number, minY: number, maxX: number, maxY: number): void {
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      if (!w.alive) continue;
      if (
        w.x + WORM_HALF_W < minX ||
        w.x - WORM_HALF_W > maxX ||
        w.y + WORM_HALF_H < minY ||
        w.y - WORM_HALF_H > maxY
      ) {
        continue;
      }
      // Push overlapping worm upward out of newly welded terrain so it NEVER gets buried!
      if (this.terrain.hasBodyCollision(w.x, w.y, WORM_HALF_W - 2, WORM_HALF_H - 2)) {
        for (let lift = 2; lift <= Math.max(48, maxY - minY + 24); lift += 2) {
          if (!this.terrain.hasBodyCollision(w.x, w.y - lift, WORM_HALF_W - 2, WORM_HALF_H - 2)) {
            w.y -= lift;
            w.prevY = w.y;
            w.vy = Math.min(w.vy, -45);
            w.grounded = false;
            break;
          }
        }
      }
    }
  }

  private updateFallingChunks(dt: number): void {
    if (this.remoteControlled) return;
    const biome = getBiomeById(this.config.biome);
    for (let i = this.fallingChunks.length - 1; i >= 0; i--) {
      const c = this.fallingChunks[i];
      if (!c.alive) {
        this.fallingChunks.splice(i, 1);
        continue;
      }
      c.prevX = c.x;
      c.prevY = c.y;
      c.age += dt;
      c.vy += GRAVITY * 0.92 * dt;

      // Horizontal wall/bridge collision check so falling slabs never phase through terrain!
      const nextX = c.x + c.vx * dt;
      const sideProbeX = nextX + Math.sign(c.vx) * (c.width * 0.45);
      if (
        sideProbeX <= 8 ||
        sideProbeX >= WORLD_WIDTH - 8 ||
        (c.vx !== 0 &&
          (this.terrain.isSolid(sideProbeX, c.y) ||
            this.terrain.isSolid(sideProbeX, c.y - c.height * 0.25)))
      ) {
        c.vx *= -0.3;
      } else {
        c.x = nextX;
      }

      c.y += c.vy * dt;
      // Keep large weldable slabs upright as they fall so re-welding never visually snaps angle!
      c.angle = c.pixelCount >= 220 ? c.angle * 0.92 : c.angle + c.vAngle * dt;

      // Drown in fluid (splash at exact fluid waterline)
      if (c.y + c.height * 0.25 >= this.waterLevel) {
        c.alive = false;
        this.listeners.onTerrainChunkLanded?.(c, false);
        this.emitEvent({
          type: 'splash',
          x: c.x,
          y: this.waterLevel,
          isLava: biome.isLavaLike,
          intensity: Math.min(1.3, 0.55 + c.pixelCount / 900),
        });
        this.fallingChunks.splice(i, 1);
        continue;
      }

      // Interact with crates & mines in the falling chunk's path!
      for (let ci = 0; ci < this.crates.length; ci++) {
        const cr = this.crates[ci];
        if (!cr.alive) continue;
        if (
          Math.abs(cr.x - c.x) <= c.width * 0.48 + 14 &&
          Math.abs(cr.y - c.y) <= c.height * 0.48 + 14
        ) {
          if (cr.kind === 'mine') {
            cr.mineTriggered = true;
            cr.mineFuse = Math.min(cr.mineFuse ?? 0.3, 0.3);
          } else {
            cr.grounded = false;
            cr.vy = Math.max(cr.vy, c.vy * 0.6);
          }
        }
      }

      // Crush damage routed through full CombatResolver / applyHitToWorm pipeline (scales with worm weight!)
      if (c.vy > 75 && c.age > 0.08) {
        const halfW = c.width * 0.45 + WORM_HALF_W;
        const halfH = c.height * 0.45 + WORM_HALF_H;
        for (let wIdx = 0; wIdx < this.worms.length; wIdx++) {
          const w = this.worms[wIdx];
          if (!w.alive || w.hp <= 0) continue;
          if (Math.abs(w.x - c.x) <= halfW && Math.abs(w.y - c.y) <= halfH) {
            const weight = CombatResolver.getEffectiveWeight(w);
            const rawCrush = Math.max(6, Math.min(24, Math.round((5 + c.pixelCount / 110 + c.vy * 0.02) / Math.sqrt(weight))));
            const kbScale = 1 / weight;
            this.applyHitToWorm(
              {
                wormId: w.id,
                damage: rawCrush,
                knockbackVx: (c.vx * 0.7 + (w.x >= c.x ? 55 : -55)) * kbScale,
                knockbackVy: -95 * kbScale,
                typeMultiplier: 1,
                effectivenessCategory: 'neutral',
                effectivenessLabel: '🪨 Aplastamiento',
                appliedStatus: null,
                passiveTriggered: null,
              },
              undefined,
              this.getActiveTeam()?.id,
              'neutral_mine',
            );
            c.alive = false;
            this.listeners.onTerrainChunkLanded?.(c, false);
            break;
          }
        }
        if (!c.alive) {
          this.fallingChunks.splice(i, 1);
          continue;
        }
      }

      // Check solid terrain impact below chunk bottom
      const footY = c.y + c.height * 0.46;
      const hitGround =
        c.age > 0.08 &&
        c.vy > 0 &&
        (this.terrain.isSolid(c.x, footY) ||
          this.terrain.isSolid(c.x - c.width * 0.3, footY) ||
          this.terrain.isSolid(c.x + c.width * 0.3, footY));

      if (hitGround || c.age > 6.0) {
        c.alive = false;
        const shouldReweld = hitGround && c.pixelCount >= 220;
        if (shouldReweld) {
          const destX = Math.round(c.x - c.width * 0.5);
          const destY = Math.round(c.y - c.height * 0.5);
          const dirty = this.terrain.stampChunkPixels(destX, destY, c.width, c.height, c.pixels);
          this.terrainVersion++;
          this.unstuckWormsInRect(destX, destY, destX + c.width, destY + c.height);
          this.listeners.onTerrainRegionDirty?.(dirty, false);
          this.listeners.onTerrainChunkWelded?.({
            kind: 'weld',
            x: destX,
            y: destY,
            w: c.width,
            h: c.height,
            rle: encodeMaskRle(c.pixels),
          });
          this.camera.triggerShake(Math.min(7, 2.5 + c.pixelCount / 350), 0.18);
        }
        this.listeners.onTerrainChunkLanded?.(c, shouldReweld);
        this.fallingChunks.splice(i, 1);
      }
    }
  }

  /**
   * Applies an authoritative terrain operation (circle, beam, or chunk re-weld)
   * on remote clients and emits the exact dirty rect for pixel-accurate TerrainVisuals repaint!
   */
  applyCarveOp(op: TerrainCarveOp, animateVisuals: boolean = true): DirtyRect {
    if (op.kind === 'circle') {
      const crater = this.terrain.carveCircle(op.cx, op.cy, op.radius, Boolean(op.isFire));
      this.terrainVersion++;
      if (animateVisuals) {
        this.listeners.onTerrainRegionDirty?.(crater, true);
      }
      // Run identical deterministic detachment mask cleanup on remote clients (chunks themselves render via delta.fc!)
      if (op.radius >= 20 && crater.pixelsRemoved >= 24) {
        const maxCells = this.config.topography === 'floating' ? 220 : 360;
        const detached = this.terrain.extractDetachedChunks(op.cx, op.cy, op.radius, maxCells, 8);
        if (animateVisuals) {
          for (let i = 0; i < detached.length; i++) {
            const d = detached[i];
            this.listeners.onTerrainRegionDirty?.(
              {
                minX: d.minX - 4,
                minY: d.minY - 4,
                maxX: d.minX + d.width + 4,
                maxY: d.minY + d.height + 4,
              },
              false,
            );
          }
        }
      }
      return crater;
    } else if (op.kind === 'beam') {
      const beam = this.terrain.carveBeam(op.x0, op.y0, op.x1, op.y1, op.radius, Boolean(op.isFire));
      this.terrainVersion++;
      if (animateVisuals) {
        this.listeners.onTerrainRegionDirty?.(beam, true);
      }
      if (beam.pixelsRemoved >= 24) {
        const maxCells = this.config.topography === 'floating' ? 220 : 360;
        const beamHalfLen = Math.hypot(op.x1 - op.x0, op.y1 - op.y0) * 0.5;
        const detached = this.terrain.extractDetachedChunks(
          (op.x0 + op.x1) * 0.5,
          (op.y0 + op.y1) * 0.5,
          beamHalfLen + op.radius + 20,
          maxCells,
          8,
        );
        if (animateVisuals) {
          for (let i = 0; i < detached.length; i++) {
            const d = detached[i];
            this.listeners.onTerrainRegionDirty?.(
              {
                minX: d.minX - 4,
                minY: d.minY - 4,
                maxX: d.minX + d.width + 4,
                maxY: d.minY + d.height + 4,
              },
              false,
            );
          }
        }
      }
      return beam;
    } else {
      // Authoritative chunk re-weld from server!
      const pixels = new Uint8Array(op.w * op.h);
      decodeMaskRle(op.rle, pixels);
      const dirty = this.terrain.stampChunkPixels(op.x, op.y, op.w, op.h, pixels);
      this.terrainVersion++;
      if (animateVisuals) {
        this.listeners.onTerrainRegionDirty?.(dirty, false);
      }
      return dirty;
    }
  }

  /**
   * Restores the exact base terrain mask (before replaying carveHistory or decoding RLE)
   * so full resynchronization always repairs any diverged client mask cleanly!
   */
  regenerateBaseTerrain(): void {
    TerrainGenerator.generate(
      this.terrain,
      this.config.biome,
      this.config.topography,
      this.config.seed ^ 0xa5a5a5a5,
    );
    this.fallingChunks = [];
  }

  applyFullTerrainRle(rle: readonly number[], targetVersion: number): void {
    decodeMaskRle(rle, this.terrain.data);
    this.terrain.markCoarseDirty();
    this.terrainVersion = targetVersion;
    this.fallingChunks = [];
  }
}
