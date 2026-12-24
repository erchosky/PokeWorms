import { getSchemeById } from '../data/schemes';
import { findStoryLevel } from '../data/story/storyCampaign';
import type { StoryRuntime } from './story/StoryRuntime';
import { getWeaponById, WeaponId } from '../data/weapons';
import { WeatherId } from '../data/weather';
import { AIController } from './AIController';
import { Camera } from './Camera';
import { MatchStats } from './MatchStats';
import { SkillshotTracker } from './SkillshotTracker';
import { SavedLocalMatch } from './MatchPersistence';
import { ShotReplayAction, ShotReplayRecord } from './ShotReplay';
import { PRNG } from './PRNG';
import { ReplayRecorder } from './ReplayRecorder';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TerrainGenerator } from './TerrainGenerator';
import { DetachedChunkDescriptor, DirtyRect, TerrainMask } from './TerrainMask';
import { canSwitchWeapon, TurnMachine } from './TurnMachine';
import {
  CombatLogEntry,
  CrateEntity,
  EngineEvent,
  FallingTerrainChunk,
  FIXED_DT,
  HudSnapshot,
  HyperBeamState,
  INITIAL_WATER_LEVEL,
  InputState,
  MatchConfig,
  MatchSummary,
  ProjectileEntity,
  SpeechBubbleEntity,
  SuddenDeathVariant,
  TeamState,
  TimeOfDay,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WORM_HALF_H,
  WormEntity,
} from './types';
import { PendingLightningStrike, WeaponExecutor, WeaponHostContext } from './WeaponExecutor';
import type { EngineDeltaSnapshot, EngineNetworkSnapshot, TerrainCarveOp, WireStateSync } from '../net/protocol';
import * as netOut from './game/networkSnapshot';
import * as sigSys from './game/signatures';
import * as netIn from './game/networkApply';
import * as combatSys from './game/combat';
import * as turnSys from './game/turnFlow';
import { JumpControls } from './game/jumpControls';
import * as wormSys from './game/wormSystem';
import * as crateSys from './game/crates';
import * as envSys from './game/environment';
import * as hudSys from './game/hud';
import * as terrainSys from './game/terrainOps';
import * as matchSys from './game/matchState';
import { RETREAT_IDLE_END } from './game/engineConstants';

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
    /** Dig only: the exact per-tick segments this carve stands for. */
    path?: readonly number[],
  ) => void;
  onTerrainRegionDirty?: (rect: DirtyRect, applyScorch?: boolean) => void;
  /**
   * Presentation only: slabs just cut out of the mask, before the hole is repainted, so the
   * renderer can lift their picture from the terrain it last drew. Fires on local and replayed
   * (online) carves alike; online chunks then arrive without pixels and match by size.
   */
  onTerrainSlabsCut?: (slabs: readonly DetachedChunkDescriptor[]) => void;
  onTerrainChunkDetached?: (chunk: FallingTerrainChunk) => void;
  onTerrainChunkLanded?: (chunk: FallingTerrainChunk, rewelded: boolean) => void;
  onTerrainChunkWelded?: (op: Extract<TerrainCarveOp, { kind: 'weld' }>) => void;
  onTerrainGirderStamped?: (op: Extract<TerrainCarveOp, { kind: 'girder' }>) => void;
  /** The authority checked terrain support (detaching loose slabs) after a beam/dig carve. */
  onTerrainSupportChecked?: (cx: number, cy: number, radius: number) => void;
}


/**
 * Deterministic match simulation. This class owns the match state and the fixed-step loop
 * (tick/fixedStep); the heavy logic lives in systems under ./game/ (combat, turn flow, worms,
 * crates, environment, HUD, terrain, network sync, match setup/saves), which receive the engine
 * as their first argument. Fields used by those systems are intentionally not `private`.
 */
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
  readonly aiRng: PRNG;
  /** Cosmetic-only randomness (quips, banter, ticker lines): never perturbs gameplay RNG (crates, crits…). */
  readonly dialogueRng: PRNG;
  readonly weaponExecutor: WeaponExecutor;
  girderAngle: number = 0;
  suddenDeathVariant: SuddenDeathVariant = 'water_rise';
  timeOfDay: TimeOfDay = 'day';
  combatLog: CombatLogEntry[] = [];
  combatLogSeq: number = 1;
  lastFootstepAt: number = 0;
  readonly jumps = new JumpControls();
  firstBloodEmitted: boolean = false;
  private tickerTimer: number = 3.2;
  lastFiredWeaponId: WeaponId = 'flamethrower';
  lastFiredPower: number = 0.6;
  lastFiredWormId: string = '';
  /** Enemies left at 0 HP by the current shot (every projectile, bolt or cluster of it). */
  shotEnemyKos: number = 0;

  teams: TeamState[] = [];
  worms: WormEntity[] = [];
  projectiles: ProjectileEntity[] = [];
  crates: CrateEntity[] = [];
  speechBubbles: SpeechBubbleEntity[] = [];
  pendingSpeechReplies: {
    wormId: string;
    text: string;
    delay: number;
    duration: number;
    color?: string;
  }[] = [];
  lastQuipBySkin = new Map<string, string>();
  fallingChunks: FallingTerrainChunk[] = [];
  hyperBeam: HyperBeamState | null = null;
  pendingLightnings: PendingLightningStrike[] = [];

  wind: number = 0;
  waterLevel: number = INITIAL_WATER_LEVEL;
  weather: WeatherId = 'clear';
  nextWeather: WeatherId = 'clear';
  weatherTurnsLeft: number = 3;
  combosTriggered: number = 0;
  hitstopTimer: number = 0;
  /** CPU checked its signature move this turn (see signatures.aiMaybeUseSignature). */
  aiSignatureChecked: boolean = false;
  lastBiomeEventRound: number = 0;
  seafoamTideOffset: number = 0;
  aimPanicCooldown: number = 0;
  lastDeltaEventLogTickerId: number = 0;
  cachedTurnQueueKey: string = '';
  cachedTurnQueueResult: {
    queue: NonNullable<HudSnapshot['turnQueue']>;
    turnsUntilMyTurn: number | null;
  } = { queue: [], turnsUntilMyTurn: null };
  lastDeltaHadFallingChunks: boolean = false;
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

  listeners: EngineListeners;
  private accumulator: number = 0;
  entityIdCounter: number = 1;
  lastShotWeaponNoRetreat: boolean = false;
  private hudEmitTimer: number = 0;
  hudDirty: boolean = false;
  lastHudSig = -1;
  cachedAmmoRef: Record<WeaponId, number> | null = null;
  cachedAmmoKey: string = '';
  suddenDeathAnnounced: boolean = false;
  lastSuddenDeathRound: number = 0;
  activeCrateDropId: string | null = null;
  lastCrateDropRound: number = 0;
  pendingCrateSkip: boolean = false;
  turnActionFired: boolean = false;
  turnDamageDealt: number = 0;
  killCamTimer: number = 0;
  killCamPrevZoom: number = 0.92;
  killCamSubstepSkip: number = 0;
  /**
   * Offline-only pacing option (never set by the server): CPU turns run at ×2 and a retreat ends
   * when the player fires again or stands still. Fixed-step simulation, so results stay identical.
   */
  quickTurnFlow: boolean = false;
  private retreatIdleTimer: number = 0;
  private inTickLoop: boolean = false;
  activeDyingWormId: string | null = null;
  activeWormCache: WormEntity | undefined = undefined;
  wormById = new Map<string, WormEntity>();
  teamById = new Map<string, TeamState>();
  private readonly cachedWeaponHost: WeaponHostContext;
  remoteControlled: boolean = false;
  localPlayerId: string | null = null;
  remoteInterpolateElapsed: number = 0;
  remoteSnapshotInterval: number = 0.055;
  lastSnapshotReceivedAt: number = 0;
  lastDeltaBaseline: EngineNetworkSnapshot | null = null;
  lastOnlineHudEmitAt: number = 0;
  pendingOnlineHudFlush: boolean = false;
  cachedTeamsSummary: HudSnapshot['teams'] = [];
  remoteGhostProjId: string | null = null;
  remoteGhostSampleTick: number = 0;
  /** Tutorial only: while true the training dummy can't drop below 1 HP nor be launched away. */
  tutorialEnemyShield: boolean = true;
  /** Tutorial only: hides the "×1.75 SÚPER / ×0.6 POCO" badges over enemies (steps not about types). */
  hideMatchupHints: boolean = false;
  /** Capture the state before every shot so the best one can be replayed (offline matches only). */
  shotReplayCapture: boolean = false;
  /** Last captured shot, waiting to find out if it becomes the match's best shot. */
  pendingShotReplay: ShotReplayRecord | null = null;
  /** Replay of the shot behind `stats.bestShot`. */
  bestShotReplay: ShotReplayRecord | null = null;
  readonly tutorialSpawns = new Map<string, { x: number; y: number }>();
  /** Story mode rules (objectives, props, twists, boss): null outside story levels. */
  story: StoryRuntime | null = null;

  input: InputState = {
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
        disableSafetySuddenDeath: Boolean(config.tutorial || config.story),
        untimedAim: Boolean(config.practice || findStoryLevel(config.story?.levelId)?.untimed),
      },
      {
        onPhaseEnter: (phase, prev) => turnSys.handlePhaseEnter(this, phase, prev),
        onCountdownSecond: (sec) => {
          this.emitEvent({ type: 'countdown_tick', value: sec });
        },
        onActionFailsafeTimeout: () => turnSys.forceClearStalledActions(this),
        hasActiveProjectilesOrActions: () => this.hasActiveActions(),
        hasPendingKOs: () => turnSys.hasPendingKOs(this),
        areAllWormsSettled: () => this.areAllWormsSettled(),
        shouldDropCrate: (_turn, round) =>
          this.config.crateFrequency > 0 &&
          round > this.lastCrateDropRound &&
          round % this.config.crateFrequency === 0,
        isMatchOver: () =>
          this.story ? this.story.evaluate() !== null : this.countSurvivingTeams() <= 1,
        isActiveWormAliveForRetreat: () => {
          const w = this.getActiveWorm();
          return Boolean(w && w.alive && w.hp > 0);
        },
        getActiveWeaponHasNoRetreat: () => this.lastShotWeaponNoRetreat,
      },
    );

    this.cachedWeaponHost = matchSys.createWeaponHost(this);
    matchSys.initMatch(this);
  }

  nextId(prefix: string): string {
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
      hudSys.emitHudSnapshot(this, true);
    }
  }

  spawnPlayerEmote(playerId: string, text: string, color?: string): void {
    const active = this.getActiveWorm();
    const target =
      (active && active.alive && active.ownerPlayerId === playerId ? active : undefined) ??
      this.worms.find((w) => w.alive && w.ownerPlayerId === playerId);
    if (!target) return;
    this.spawnSpeechBubble(target, text.slice(0, 64), 2.4, color, true);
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

  /**
   * Multi-team surrender: knocks one team out without interrupting another team's turn.
   * Only when it was that team's turn, or a single team is left, does the turn flow move on.
   */
  eliminateTeam(teamId: string): void {
    const activeTeamId = this.getActiveTeam()?.id;
    for (const w of this.worms) {
      if (w.teamId === teamId && w.alive) {
        w.alive = false;
        w.hp = 0;
        w.animState = 'ko';
      }
    }
    if (activeTeamId === teamId || this.countSurvivingTeams() <= 1) {
      this.turnMachine.transitionTo('VICTORY_CHECK');
    } else {
      hudSys.emitHudSnapshot(this, true);
    }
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
    // Same as a manual pick: otherwise the reticle stays at the map's center and a Thunder
    // fired with the aim arrows + FIRE (touch / pad) lands far away from the dummy.
    if (getWeaponById(select).requiresTargetClick) this.resetTargetCursor();
    this.cachedAmmoRef = null;
    this.cachedAmmoKey = '';
    hudSys.emitHudSnapshot(this, true);
  }

  /** Free practice: training dummies are back to full health every turn. */
  healPracticeDummies(): void {
    if (!this.config.practice) return;
    const humanId = this.getTutorialHumanTeamId();
    for (const w of this.worms) {
      if (w.teamId === humanId || !w.alive) continue;
      w.hp = w.maxHp;
      w.displayHp = w.maxHp;
    }
    hudSys.emitHudSnapshot(this, true);
  }

  getTutorialHumanTeamIndex(): number {
    const idx = this.teams.findIndex((t) => t.controller === 'human');
    return idx >= 0 ? idx : 0;
  }

  getTutorialHumanTeamId(): string | undefined {
    return this.teams[this.getTutorialHumanTeamIndex()]?.id;
  }

  /** Tutorial: the player's worms can never die; the dummy only once its shield is dropped. */
  isTutorialProtected(worm: WormEntity): boolean {
    if (!this.config.tutorial) return false;
    if (worm.teamId === this.getTutorialHumanTeamId()) return true;
    return this.tutorialEnemyShield;
  }

  enforceTutorialHpFloor(): void {
    if (!this.config.tutorial) return;
    for (const w of this.worms) {
      if (w.alive && w.hp < 1 && this.isTutorialProtected(w)) w.hp = 1;
    }
  }

  getTutorialSpawnPoints(teamSizes: number[]): { x: number; y: number }[] {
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
  respawnTutorialWorm(worm: WormEntity): boolean {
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

  getWeaponHost(): WeaponHostContext {
    return this.cachedWeaponHost;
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
    this.jumps.reset();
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
    if (!canSwitchWeapon(this.turnMachine.phase)) return false;
    const def = getWeaponById(weaponId);
    const scheme = getSchemeById(this.config.scheme);
    if (!scheme.unlockAllTurn1 && def.unlockTurn > Math.max(1, team.turnsTaken)) return false;
    if (!WeaponExecutor.hasAmmo(team, weaponId)) return false;
    team.selectedWeapon = weaponId;
    const activeW = this.getActiveWorm();
    if (activeW) {
      activeW.lastWeaponId = weaponId;
    }
    if (def.requiresTargetClick) this.resetTargetCursor();
    hudSys.emitHudSnapshot(this);
    return true;
  }

  /** Puts the Thunder / Teleport reticle just in front of the active worm (not wherever it was left). */
  private resetTargetCursor(): void {
    this.usingKeyboardTarget = false;
    const w = this.getActiveWorm();
    if (!w) return;
    this.targetCursorX = w.x + w.facing * 90;
    this.targetCursorY = Math.max(100, w.y - 40);
  }

  setGrenadeFuse(seconds: number, fromAI: boolean = false): void {
    if (!Number.isFinite(seconds)) return;
    const team = this.getActiveTeam();
    if (!team) return;
    if (!fromAI && this.isActiveWormAI()) return;
    team.grenadeFuse = Math.max(1, Math.min(5, Math.round(seconds)));
    hudSys.emitHudSnapshot(this);
  }

  /** Fires the active worm's signature move (1 charge per match). */
  useSignature(fromAI: boolean = false): boolean {
    if (!fromAI && this.isActiveWormAI()) return false;
    return sigSys.activateSignature(this);
  }

  canUseSignature(): boolean {
    return sigSys.canUseSignature(this);
  }

  toggleAirstrikeDirection(fromAI: boolean = false): void {
    const team = this.getActiveTeam();
    if (!team) return;
    if (!fromAI && this.isActiveWormAI()) return;
    team.airstrikeDirection = (team.airstrikeDirection * -1) as 1 | -1;
    hudSys.emitHudSnapshot(this);
  }

  setAirstrikeDirection(dir: 1 | -1, fromAI: boolean = false): void {
    const team = this.getActiveTeam();
    if (!team) return;
    if (!fromAI && this.isActiveWormAI()) return;
    team.airstrikeDirection = dir;
    hudSys.emitHudSnapshot(this);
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
      this.captureShotReplay(worm, { kind: 'thunder', x: wx, y: wy });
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
    hudSys.emitHudSnapshot(this, true);
    return true;
  }

  /** Called right before a weapon goes off: snapshots the world so the shot can be replayed. */
  captureShotReplay(worm: WormEntity, action: ShotReplayAction): void {
    if (!this.shotReplayCapture || this.remoteControlled) return;
    const save = this.exportLocalSaveState();
    // The wire snapshot rounds aim and positions. Keep full precision locally
    // so a long flight cannot miss a ledge because of network compression.
    for (const saved of save.snapshot.worms) {
      const source = this.wormById.get(saved.id);
      if (!source) continue;
      saved.x = source.x;
      saved.y = source.y;
      saved.vx = source.vx;
      saved.vy = source.vy;
      saved.aimAngle = source.aimAngle;
    }
    this.pendingShotReplay = {
      save,
      wormId: worm.id,
      turn: this.turnMachine.turnCount,
      action,
    };
  }

  /** The best-shot record just changed: keep the replay of the shot that caused it. */
  promoteShotReplay(attackerWormId: string): void {
    const pending = this.pendingShotReplay;
    if (pending && pending.wormId === attackerWormId && pending.turn === this.turnMachine.turnCount) {
      this.bestShotReplay = pending;
    }
  }

  exportLocalSaveState(): SavedLocalMatch {
    return matchSys.exportLocalSaveState(this);
  }

  restoreLocalSaveState(saved: SavedLocalMatch): void {
    return matchSys.restoreLocalSaveState(this, saved);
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
    this.camera.setOverview(false);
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
          hudSys.emitHudSnapshot(this, false);
        }
      }
      // Local client-side prediction for own worm movement, aiming & charge bar (0ms feel!)
      // Also advance local countdown timers smoothly between server deltas!
      if (this.turnMachine.phase === 'PLAYER_CONTROL' && this.turnMachine.turnTimer > 0) {
        this.turnMachine.turnTimer = Math.max(0, this.turnMachine.turnTimer - clampedRealDt);
      }
      for (const worm of this.worms) {
        if (worm.alive) wormSys.advanceHealthFeedback(worm, clampedRealDt);
      }
      netIn.advanceRemoteSpeechBubbles(this, clampedRealDt);
      netIn.predictLocalControls(this, clampedRealDt);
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
        hudSys.emitHudSnapshot(this, true);
      }
    }

    // Quick turn flow (offline option): CPU turns play at double speed. Kill-cam slow-mo still wins.
    if (timeScale === 1 && this.shouldFastForwardCpuTurn()) timeScale = 2;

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

    // Update smooth camera interpolation at display refresh rate (it keeps up with a fast-forward)
    this.updateCameraFocus(clampedRealDt * Math.max(1, timeScale));
  }

  /** True while a CPU worm owns the turn and the offline quick turn flow is on. */
  private shouldFastForwardCpuTurn(): boolean {
    if (!this.quickTurnFlow || this.remoteControlled || this.config.demoMode) return false;
    const phase = this.turnMachine.phase;
    if (phase === 'MATCH_OVER' || phase === 'VICTORY_CHECK') return false;
    return this.isActiveWormAI();
  }

  /**
   * Quick turn flow: during a retreat, firing again ends the turn, and so does standing still on
   * the ground for a moment (CPU included). Returns true when the retreat was cut short.
   */
  private maybeEndRetreatEarly(worm: WormEntity, input: InputState, dt: number): boolean {
    if (this.turnMachine.phase !== 'RETREAT' || !this.quickTurnFlow || this.remoteControlled) {
      this.retreatIdleTimer = 0;
      return false;
    }
    if (input.fireJustPressed && !this.isActiveWormAI()) {
      this.retreatIdleTimer = 0;
      this.turnMachine.endRetreatEarly();
      return true;
    }
    const busy =
      input.left || input.right || input.jumpForward || input.jumpBack ||
      !worm.grounded || worm.rope.active || worm.dig.active || Math.abs(worm.vx) > 8;
    this.retreatIdleTimer = busy ? 0 : this.retreatIdleTimer + dt;
    if (this.retreatIdleTimer >= RETREAT_IDLE_END) {
      this.retreatIdleTimer = 0;
      this.turnMachine.endRetreatEarly();
      return true;
    }
    return false;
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
    envSys.updateAimPanicAndChessClock(this, dt);
    turnSys.updateDyingSequence(this, dt);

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
      // A human's worm played by the CPU (AFK / disconnect cover): their feats are not theirs
      if (isAI && activeWorm?.botControlled && activeWorm.ownerPlayerId) {
        this.stats.cpuCoveredOwners.add(activeWorm.ownerPlayerId);
      }
      const effectiveAiController =
        activeTeam.controller !== 'human' ? activeTeam.controller : 'ai_trainer';

      if (
        isAI &&
        (this.turnMachine.phase === 'PLAYER_CONTROL' ||
          this.turnMachine.phase === 'CHARGING')
      ) {
        const shooter = this.worms.find(w => w.id === this.lastFiredWormId);
        const lastEnemyWeaponId = shooter && shooter.teamId !== activeTeam.id ? this.lastFiredWeaponId : undefined;
        const aiCmd = this.ai.update({
          dt,
          turnCount: this.turnMachine.turnCount,
          controller: effectiveAiController,
          worm: activeWorm,
          team: activeTeam,
          worms: this.story ? this.story.aiVisibleWorms(this.worms) : this.worms,
          terrain: this.terrain,
          wind: this.wind,
          weather: this.weather,
          waterLevel: this.waterLevel,
          rng: this.aiRng,
          isCharging: activeWorm.isCharging,
          crates: this.story ? this.story.aiVisibleCrates(this.crates, activeTeam.id) : this.crates,
          surfaceZones: this.surfaceZones,
          lastEnemyWeaponId,
          repeatedBlastRadius: shooter && lastEnemyWeaponId &&
            this.stats.weaponUsesByTeam(shooter.teamId, lastEnemyWeaponId) >= 2
            ? getWeaponById(lastEnemyWeaponId).blastRadius : 0,
        });
        if (this.turnMachine.phase === 'PLAYER_CONTROL') sigSys.aiMaybeUseSignature(this, effectiveAiController);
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
          this.crates,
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

      if (!this.maybeEndRetreatEarly(activeWorm, frameInput, dt)) {
        wormSys.processWormControls(this, activeWorm, activeTeam, frameInput, dt);
      }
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

    combatSys.updateProjectiles(this, dt);
    wormSys.updateWorms(this, dt);
    this.story?.update(dt);
    crateSys.updateCrates(this, dt);
    if (this.fallingChunks.length > 0) {
      terrainSys.updateFallingChunks(this, dt);
    }
    if (!skipCameraUpdate) {
      this.updateCameraFocus(dt);
    }

    // Dirty-checked HUD updates (max ~10Hz, skips React re-render when unchanged!)
    this.hudEmitTimer += dt;
    if (this.hudDirty || this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.hudDirty = false;
      hudSys.emitHudSnapshot(this, false);
    }
  }

  scheduleSpeechReply(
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

  spawnSpeechBubble(
    worm: WormEntity,
    text: string,
    duration: number = 2.4,
    color?: string,
    playerEmote = false,
  ): void {
    // Guided tutorial: the quips would cover the dummy (and the hints); free practice keeps them
    if (this.config.tutorial && !this.config.practice) return;
    const team = this.teamById.get(worm.teamId);
    // Keep speech bubbles on screen long enough to actually read them (scales with text length)
    const finalDur = Math.max(duration + 2.4, 2.2 + text.length * 0.07);
    this.speechBubbles = this.speechBubbles.filter((b) => b.wormId !== worm.id);
    this.speechBubbles.push({
      id: this.nextId('bubble'),
      ...(playerEmote ? { playerEmote: true } : {}),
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

  // ==================== HELPERS & SNAPSHOTS ====================

  /** A replay can still have chain reactions or falling victims after the projectile disappears. */
  isShotSettling(): boolean {
    return this.hasActiveActions() || !this.areAllWormsSettled() ||
      this.worms.some((w) => w.dyingPhase === 'countdown');
  }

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
    this.updateCinematicZoom();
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
        // Frame the practice lane while aiming. Keep manual camera control and close-ups intact.
        const aiming = this.turnMachine.phase === 'PLAYER_CONTROL' || this.turnMachine.phase === 'CHARGING';
        const lead = this.config.practice && aiming && !this.usingKeyboardTarget
          ? Math.min(290, this.camera.viewportWidth * 0.21 / this.camera.zoom) * activeWorm.facing : 0;
        this.camera.follow(wx + lead, wy);
      }
    }
    this.camera.update(dt);
  }

  /** Picks the cinematic zoom factor for the current phase (presentation only, never simulation). */
  private cinematicLastPhase: string = '';

  private updateCinematicZoom(): void {
    const cam = this.camera;
    const phaseNow = this.turnMachine.phase;
    // New turn (also on online clients, where phase changes arrive from the server)
    if (phaseNow === 'TURN_INTRO' && this.cinematicLastPhase !== 'TURN_INTRO') cam.resetTurnZoomOverride();
    this.cinematicLastPhase = phaseNow;
    if (this.config.demoMode || this.killCamTimer > 0) {
      cam.setAutoZoom(1);
      return;
    }
    const f = cam.cinematicFactors();
    const phase = this.turnMachine.phase;
    if (this.activeDyingWormId) cam.setAutoZoom(f.ko);
    else if (this.projectiles.length > 0 || this.hyperBeam?.active) cam.setAutoZoom(f.flight);
    else if (phase === 'TURN_INTRO') cam.setAutoZoom(f.intro);
    else if (phase === 'PLAYER_CONTROL' || phase === 'CHARGING') cam.setAutoZoom(f.aim);
    else cam.setAutoZoom(1);
  }

  pushLog(msg: string): void {
    this.tickerText = msg;
    this.tickerTimer = 3.2;
    this.tickerId++;
    this.eventLog.unshift(msg);
    if (this.eventLog.length > 8) this.eventLog.pop();
    this.hudDirty = true;
  }

  emitFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number = 1,
  ): void {
    this.emitEvent({ type: 'floating_text', x, y, text, color, scale });
  }

  emitEvent(event: EngineEvent): void {
    this.listeners.onEvent?.(event);
  }

  getHudSnapshot(): HudSnapshot {
    return hudSys.getHudSnapshot(this);
  }

  // ==================== NETWORK SYNC (AUTHORITATIVE SERVER <-> CLIENT) ====================
  getNetworkSnapshot(tick: number, updateBaseline: boolean = true): EngineNetworkSnapshot {
    return netOut.getNetworkSnapshot(this, tick, updateBaseline);
  }

  /**
   * Produces a compact quantized delta snapshot vs the last broadcast state.
   * Returns null if nothing meaningful changed since the previous broadcast (zero wasted bandwidth!).
   */
  getNetworkDeltaSnapshot(tick: number, keyframe: boolean = false): EngineDeltaSnapshot | null {
    return netOut.getNetworkDeltaSnapshot(this, tick, keyframe);
  }

  applyWireSync(sync: WireStateSync): void {
    return netIn.applyWireSync(this, sync);
  }

  applyNetworkSnapshot(snap: EngineNetworkSnapshot): void {
    return netIn.applyNetworkSnapshot(this, snap);
  }

  applyNetworkDelta(delta: EngineDeltaSnapshot): void {
    return netIn.applyNetworkDelta(this, delta);
  }

  /**
   * Applies an authoritative terrain operation (circle, beam, or chunk re-weld)
   * on remote clients and emits the exact dirty rect for pixel-accurate TerrainVisuals repaint!
   */
  applyCarveOp(op: TerrainCarveOp, animateVisuals: boolean = true): DirtyRect {
    return terrainSys.applyCarveOp(this, op, animateVisuals);
  }

  /**
   * Restores the exact base terrain mask (before replaying carveHistory or decoding RLE)
   * so full resynchronization always repairs any diverged client mask cleanly!
   */
  regenerateBaseTerrain(): void {
    return terrainSys.regenerateBaseTerrain(this);
  }

  applyFullTerrainRle(rle: readonly number[], targetVersion: number): void {
    return terrainSys.applyFullTerrainRle(this, rle, targetVersion);
  }
}
