import { BiomeId, TopographyId } from '../data/biomes';
import { HeldItemId } from '../data/heldItems';
import { PokemonRole, PokemonSkinId } from '../data/pokemonSkins';
import { ElementType } from '../data/typeChart';
import { StatusEffectType, WeaponId } from '../data/weapons';
import { WeatherId } from '../data/weather';
import type { StoryHud, StoryLevelResult, StoryMatchConfig } from '../data/story/storyTypes';

export const WORLD_WIDTH = 2400;
export const WORLD_HEIGHT = 1100;
export const INITIAL_WATER_LEVEL = 980;
export const CHARGE_PER_SECOND = 0.92;
export const FIXED_DT = 1 / 60;
export const GRAVITY = 520; // px/s^2
export const WORM_WIDTH = 24;
export const WORM_HEIGHT = 32;
export const WORM_HALF_W = WORM_WIDTH / 2;
export const WORM_HALF_H = WORM_HEIGHT / 2;

export type ControllerType =
  | 'human'
  | 'ai_novice'
  | 'ai_trainer'
  | 'ai_champion'
  | 'ai_lv1'
  | 'ai_lv2'
  | 'ai_lv3'
  | 'ai_lv4'
  | 'ai_lv5';

export function getAiDifficultyLevel(controller: ControllerType): number {
  switch (controller) {
    case 'ai_lv1':
    case 'ai_novice':
      return 1;
    case 'ai_lv2':
      return 2;
    case 'ai_lv3':
    case 'ai_trainer':
      return 3;
    case 'ai_lv4':
      return 4;
    case 'ai_lv5':
    case 'ai_champion':
      return 5;
    default:
      return 0;
  }
}

export type SurfaceZoneKind =
  | 'fire'
  | 'smoke'
  | 'steam'
  | 'toxic'
  | 'water'
  | 'ice'
  | 'bush'
  | 'psychic'
  | 'mud'
  | 'cursed';

export interface SurfaceZoneEntity {
  id: string;
  kind: SurfaceZoneKind;
  x: number;
  y: number;
  radius: number;
  turnsRemaining: number;
  ownerTeamId?: string;
  spreadStage?: number;
  grown?: boolean; // For seed_bomb bushes that sprout next turn
}

export interface LastShotRecord {
  weaponId: WeaponId;
  points: { x: number; y: number }[];
  impactX: number;
  impactY: number;
  aimAngle?: number;
  facing?: 1 | -1;
  power?: number;
}

export type SuddenDeathVariant = 'water_rise' | 'terrain_crumble' | 'storm_fury';
export type TimeOfDay = 'day' | 'dawn' | 'night';

export interface CombatLogEntry {
  id: number;
  turn: number;
  round: number;
  attackerName: string;
  attackerColor: string;
  victimName: string;
  victimColor?: string;
  weaponName: string;
  damage: number;
  effectiveness?: 'super' | 'weak' | 'immune' | 'neutral';
  ko?: boolean;
  drowned?: boolean;
}

export type MatchSchemeId = 'classic' | 'roper' | 'chaos_1hp' | 'super_rain' | 'competitive' | 'custom';

export interface SpeechBubbleEntity {
  playerEmote?: boolean;
  id: string;
  wormId: string;
  ownerPlayerId?: string;
  x: number;
  y: number;
  prevX?: number;
  prevY?: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type TurnPhase =
  | 'TURN_INTRO'
  | 'PLAYER_CONTROL'
  | 'CHARGING'
  | 'ACTION_ACTIVE'
  | 'RETREAT'
  | 'SETTLING'
  | 'DAMAGE_RESOLUTION'
  | 'CRATE_DROP'
  | 'SUDDEN_DEATH_UPDATE'
  | 'VICTORY_CHECK'
  | 'MATCH_OVER';

export interface WormStatusState {
  burnTurns: number;
  poisonTurns: number;
  paralyzeTurns: number;
  burnOwnerTeamId?: string;
  poisonOwnerTeamId?: string;
  paralyzeAppliedTurn?: number;
}

export interface RopeState {
  active: boolean;
  anchorX: number;
  anchorY: number;
  length: number;
  shooting: boolean;
  tipX: number;
  tipY: number;
  dirX: number;
  dirY: number;
}

export interface DigState {
  active: boolean;
  remaining: number;
  dirX: number;
  dirY: number;
  hitWormIds: Set<string>;
}

export interface HyperBeamState {
  active: boolean;
  phase: 'charging' | 'firing';
  timer: number;
  originX: number;
  originY: number;
  dirX: number;
  dirY: number;
  endX: number;
  endY: number;
  width: number;
  wormId: string;
  teamId: string;
}

export interface WormEntity {
  id: string;
  teamId: string;
  name: string;
  /** Signature move spent this match (1 charge). */
  signatureUsed?: boolean;
  /** Armed signature (Golpe y Fuga, Ojo de Halcón, Furia, Adaptación): lasts this turn. */
  signatureArmed?: boolean;
  /** Baluarte: no knockback and -30% damage until this worm's next turn. */
  signatureGuard?: boolean;
  ownerPlayerId?: string;
  ownerName?: string;
  botControlled?: boolean;
  disconnected?: boolean;
  skinId: PokemonSkinId;
  type: ElementType;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aimAngle: number; // local elevation in radians [-PI/2, PI/2] relative to facing
  hp: number;
  maxHp: number;
  alive: boolean;
  drowned: boolean;
  grounded: boolean;
  tumbling: boolean;
  skidding: boolean;
  slopeAngle: number;
  walkCycle: number;
  animState: 'idle' | 'walk' | 'aim' | 'flying' | 'hurt' | 'victory' | 'ko';
  hurtTimer: number;
  status: WormStatusState;
  pendingDamage: number;
  compensatedReady: boolean; // Dragoworm passive (100% HP first hit -30%)
  tombstoneX?: number;
  tombstoneY?: number;
  tombstoneVx?: number;
  tombstoneVy?: number;
  tombstoneAngle?: number;
  tombstoneGrounded?: boolean;
  dyingPhase?: 'none' | 'countdown';
  dyingTimer?: number;
  dyingKillerTeamId?: string;
  isCharging: boolean;
  chargeRatio: number;
  airSpinAngle: number;
  rope: RopeState;
  dig: DigState;
  lastDamagedByTeamId?: string;
  lastDamagedByWormId?: string;
  lastDamagedAt?: number;
  // Phase 1 & 2 tactical systems
  heldItem?: HeldItemId;
  heldItemUsed?: boolean;
  stamina: number;
  maxStamina: number;
  evolutionCharge: number; // 0..100
  evolved: boolean;
  hitByWormCounts?: Record<string, number>;
  grudgeTargetWormId?: string;
  aimedAt?: boolean;
  lastShot?: LastShotRecord;
  /** Protective energy barrier that absorbs the next incoming hit */
  shieldActive?: boolean;
  /** Remember last weapon selected by this specific worm */
  lastWeaponId?: WeaponId;
  /** Smoothly animated visual HP for gradual drain feedback */
  displayHp?: number;
  /** Cumulative recent damage popup counter (-35) */
  recentDamageTaken?: number;
  recentDamageTimer?: number;
  /** True in Ranked/Competitive normalized mode (equal species HP/speed/weight/knockback/passives) */
  normalized?: boolean;
}

export interface TeamConfigMember {
  name: string;
  skinId: PokemonSkinId;
  heldItem?: HeldItemId;
  ownerPlayerId?: string;
  ownerName?: string;
  botControlled?: boolean;
  disconnected?: boolean;
  /**
   * Presentation only (the simulation never reads it): online rank tier of the owner's account,
   * set by the server for Silver and above so the name plate can show it.
   */
  rankTierId?: string;
}

export interface TeamConfig {
  id: string;
  name: string;
  color: string;
  controller: ControllerType;
  members: TeamConfigMember[];
}

export interface TeamState {
  id: string;
  name: string;
  color: string;
  controller: ControllerType;
  ammo: Record<WeaponId, number>;
  selectedWeapon: WeaponId;
  grenadeFuse: number;
  airstrikeDirection: 1 | -1;
  turnsTaken: number;
  nextWormIndex: number;
  wormIds: string[];
  legendaryCharge?: number; // 0..100 team bar for mid-match Legendary Event
  legendaryTriggered?: boolean;
  chessClockRemaining?: number; // seconds left when chess clock is active
  lastShot?: LastShotRecord;
}

export type ProjectileKind =
  | 'standard'
  | 'grenade'
  | 'sticky'
  | 'piercing'
  | 'cluster_parent'
  | 'cluster_child'
  | 'lightning_bolt'
  | 'voltorb'
  | 'holy';

export interface ProjectileEntity {
  id: string;
  weaponId: WeaponId;
  kind: ProjectileKind;
  ownerWormId: string;
  ownerTeamId: string;
  type: ElementType;
  x: number;
  y: number;
  prevX?: number;
  prevY?: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  fuse: number; // >0 means countdown timer
  restitution: number;
  affectedByWind: number;
  gravityScale: number;
  baseDamage: number;
  blastRadius: number;
  knockback: number;
  destroysTerrain: boolean;
  stuck: boolean;
  stuckWormId?: string;
  stuckOffsetX?: number;
  stuckOffsetY?: number;
  pierceRemaining: number;
  inTerrain: boolean;
  voltorbFacing?: 1 | -1;
  voltorbHopTimer?: number;
  holyStopped?: boolean;
  holyChoirPlayed?: boolean;
  holyCountdown?: number;
  statusEffect?: {
    type: StatusEffectType;
    chance: number;
  };
  rotation: number;
  trailTimer: number;
  alive: boolean;
  originX?: number;
  originY?: number;
  bounces?: number;
  perfectShot?: boolean;
}

export type CrateKind =
  | 'medkit'
  | 'ammo'
  | 'mine'
  | 'berry'
  | 'rare_weapon'
  | 'trap'
  | 'weather'
  | 'held_item';

export interface CrateEntity {
  id: string;
  kind: CrateKind;
  x: number;
  y: number;
  prevX?: number;
  prevY?: number;
  vy: number;
  grounded: boolean;
  parachute: boolean;
  rewardWeaponId?: WeaponId;
  mineArmed?: boolean;
  mineTriggered?: boolean;
  mineFuse?: number;
  spawnedRound?: number;
  alive: boolean;
  bobPhase: number;
  /** Landed somewhere dangerous (water's edge / map border): richer loot + Risky Loot XP. */
  risky?: boolean;
}

export interface FallingTerrainChunk {
  id: string;
  originX: number;
  originY: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  width: number;
  height: number;
  pixelCount: number;
  dominantMaterial: number;
  /** Row-major pixel material mask (width * height) for exact visual cut & re-weld */
  pixels: Uint8Array;
  age: number;
  alive: boolean;
}

export interface MatchConfig {
  teams: TeamConfig[];
  biome: BiomeId;
  topography: TopographyId;
  seed: number;
  turnTime: number; // 20, 35, 50
  suddenDeathTurn: number; // 8, 12, 18, or 0 for off
  crateFrequency: number; // turns between drops (1, 2, 3, or 0 for off)
  scheme?: MatchSchemeId;
  demoMode?: boolean;
  isDailyChallenge?: boolean;
  dailyDateKey?: string;
  /** Daily Challenge rule of the day (src/data/missions.ts DAILY_MUTATORS), for the HUD and records. */
  dailyMutatorId?: string;
  legendaryEventEnabled?: boolean;
  weatherEnabled?: boolean;
  chessClockEnabled?: boolean;
  chessClockSeconds?: number;
  chessClockIncrement?: number;
  /** Guided tutorial: fixed map, the human team always plays, nobody can really die. */
  tutorial?: boolean;
  /** Free practice (on top of `tutorial`): every weapon is infinite, dummies of several types heal each turn. */
  practice?: boolean;
  /**
   * Presentation only: while charging, draw the first ~0.45 s of the shot's flight (Quick match and
   * online Casual; never Ranked). Never changes the simulation.
   */
  aimAssistArc?: boolean;
  /** Disable random status procs, random weather changes, and legendary RNG (Competitive mode). */
  disableRng?: boolean;
  /** Normalize skin HP & speed variance for ranked fairness. */
  normalizeStats?: boolean;
  /** Force human team to always act first (Quick Match / Time-to-Fun). */
  humanFirst?: boolean;
  /** Custom scheme overrides when scheme === 'custom'. */
  customSchemeId?: string;
  /** Sudden Death variant (defaults deterministically from seed if omitted). */
  suddenDeathVariant?: SuddenDeathVariant;
  /** Time of day atmosphere variant (defaults deterministically from seed if omitted). */
  timeOfDay?: TimeOfDay;
  /** Story mode level (offline only): hand-made map, objectives, twists and stars. */
  story?: StoryMatchConfig;
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fireHeld: boolean;
  fireJustPressed: boolean;
  fireJustReleased: boolean;
  jumpForward: boolean;
  jumpBack: boolean;
  firePower?: number;
  cancelCharge?: boolean;
}

export interface EngineEvent {
  type:
    | 'explosion'
    | 'crater'
    | 'damage'
    | 'floating_text'
    | 'splash'
    | 'fire_weapon'
    | 'bounce'
    | 'jump'
    | 'crate_pickup'
    | 'crate_drop'
    | 'crate_land'
    | 'turn_start'
    | 'turn_timeout'
    | 'sudden_death'
    | 'holy_choir'
    | 'countdown_tick'
    | 'victory'
    | 'teleport'
    | 'melee_hit'
    | 'dig_tick'
    | 'lightning_strike'
    | 'hyper_beam_charge'
    | 'hyper_beam_fire'
    | 'vine_attach'
    | 'mine_beep'
    | 'speech_bubble'
    | 'worm_bounce'
    | 'worm_skid'
    | 'ko_countdown'
    | 'kill_cam'
    | 'evolution'
    | 'combo'
    | 'weather_change'
    | 'biome_event'
    | 'grudge'
    | 'item_trigger'
    | 'legendary_event'
    | 'girder_place'
    | 'hitstop'
    | 'footstep'
    | 'shield_activate'
    | 'shield_block'
    | 'heal_pulse'
    | 'perfect_shot'
    | 'skillshot'
    | 'terrain_collapse'
    | 'status_apply'
    | 'status_tick'
    | 'status_cure'
    | 'first_blood'
    | 'team_eliminated'
    | 'last_worm'
    | 'friendly_fire'
    | 'miss_shot'
    | 'story_prop_break'
    | 'story_twist'
    | 'story_line'
    | 'signature'
    | 'critical_impact';
  x?: number;
  y?: number;
  radius?: number;
  color?: string;
  text?: string;
  scale?: number;
  weaponId?: WeaponId;
  attackType?: ElementType;
  skinId?: PokemonSkinId;
  crateKind?: CrateKind;
  effectiveness?: 'super' | 'weak' | 'immune' | 'neutral';
  statusKind?: 'burn' | 'poison' | 'paralyze';
  isEnemyTurn?: boolean;
  isLava?: boolean;
  intensity?: number;
  wormId?: string;
  teamId?: string;
  value?: number;
  material?: number;
  endX?: number;
  endY?: number;
}

export interface AwardEntry {
  title: string;
  subtitle: string;
  winnerName: string;
  teamColor: string;
  valueLabel: string;
}

export interface BestShotRecord {
  wormName: string;
  skinId: PokemonSkinId;
  teamColor: string;
  weaponId: WeaponId;
  damage: number;
  kills: number;
  turn: number;
  x: number;
  y: number;
  aimAngle: number;
  facing: 1 | -1;
  power: number;
}

export interface WeaponTelemetryEntry {
  uses: number;
  totalDamage: number;
  kos: number;
}

export interface WormMatchStat {
  wormId: string;
  name: string;
  skinId: PokemonSkinId;
  teamId: string;
  alive: boolean;
  hpLeft: number;
  damageDealt: number;
  kos: number;
  shots: number;
  bestShot: number;
  /** Signature move spent this match. */
  signatureUsed?: boolean;
  ownerPlayerId?: string;
  ownerName?: string;
}

/** Who knocked out whom (KOs credited to an enemy only), for the Nemesis record. */
export interface KoLogEntry {
  killerSkinId: PokemonSkinId;
  killerTeamId: string;
  killerOwnerPlayerId?: string;
  killerOwnerName?: string;
  victimSkinId: PokemonSkinId;
  victimTeamId: string;
  victimOwnerPlayerId?: string;
}

export interface TeamFeats {
  /** Shots that knocked out two or more enemies. */
  multiKo: number;
  focusSash: number;
  tombstoneKos: number;
  combos: number;
}

export interface MatchSummary {
  winnerTeamId: string | null;
  winnerTeamName: string | null;
  winnerColor: string | null;
  isDraw: boolean;
  totalTurns: number;
  teamStats: {
    teamId: string;
    teamName: string;
    color: string;
    aliveWorms: number;
    totalDamageDealt: number;
    superEffectiveHits: number;
    kos: number;
    drownings: number;
    terrainDestroyed: number;
  }[];
  survivorSkins: { name: string; skinId: PokemonSkinId }[];
  awards: AwardEntry[];
  playerStats?: Record<string, { damageDealt: number; kos: number }>;
  combosTriggered?: number;
  isDailyChallenge?: boolean;
  dailyDateKey?: string;
  dailyScore?: number;
  /** Daily Challenge streak after this match (first finished Daily of the day only). */
  dailyStreak?: number;
  /** KOs you scored on your Nemesis this match (pays revenge XP). */
  nemesisRevenge?: number;
  bestShot?: BestShotRecord | null;
  finalKillShot?: BestShotRecord | null;
  weaponTelemetry?: Partial<Record<WeaponId, WeaponTelemetryEntry>>;
  /** teamId -> weaponId -> shots fired by that team. */
  teamWeaponUses?: Record<string, Record<string, number>>;
  /** Per-worm breakdown for the end-of-match stats panel. */
  wormStats?: WormMatchStat[];
  skinTelemetry?: Record<string, { damage: number; kos: number; survived: boolean; won: boolean; bestShot: number }>;
  /** Per held item carried at match end (crate pickups included): picks / wins / KOs for balance. */
  heldItemTelemetry?: Record<string, { picks: number; wins: number; kos: number }>;
  humanMovedThisMatch?: boolean;
  /** Online: players the CPU played at least one turn for (AFK / disconnect cover). */
  cpuCoveredPlayerIds?: string[];
  maxDrownedInOneTurn?: number;
  tombstoneKills?: number;
  /** Per-team feats, so a CPU's play never unlocks the player's achievement. */
  teamFeats?: Record<string, TeamFeats>;
  focusSashSaves?: number;
  koLog?: KoLogEntry[];
  skillshotBonusXp?: number;
  /** Per-turn team HP history for the Victory Screen HP-over-time graph */
  hpTimeline?: { turn: number; teamHps: Record<string, number> }[];
  /** Story mode: outcome, stars and the player's worms at the end of the level. */
  story?: StoryLevelResult;
}

export interface TurnQueueEntry {
  wormId: string;
  name: string;
  ownerPlayerId?: string;
  ownerName?: string;
  skinId: PokemonSkinId;
  teamId: string;
  teamColor: string;
  botControlled?: boolean;
  isCurrent: boolean;
}

export interface HudSnapshot {
  /** Local camera state only, never sent over the network. */
  overview?: boolean;
  phase: TurnPhase;
  turnCount: number;
  roundCount: number;
  activeTeamTurnNumber: number;
  turnTimer: number;
  wind: number;
  waterLevel: number;
  suddenDeathActive: boolean;
  /** Rounds left before Sudden Death (null/undefined when disabled or already active). */
  suddenDeathInRounds?: number | null;
  suddenDeathVariant?: SuddenDeathVariant;
  timeOfDay?: TimeOfDay;
  activeTeamId: string;
  activeWormId: string;
  activeWormName: string;
  activeWormOwnerPlayerId?: string;
  activeWormOwnerName?: string;
  activeWormBotControlled?: boolean;
  activeWormSkinId: PokemonSkinId;
  activeWormType: ElementType;
  activeWormRole: PokemonRole;
  activeWormWeight: number;
  lastShotAvailable: boolean;
  followUp?: 'stopDig' | 'detonate';
  activeWormHp: number;
  activeWormMaxHp: number;
  activeWormStamina: number;
  activeWormMaxStamina: number;
  activeWormEvolutionCharge: number;
  activeWormEvolved: boolean;
  activeWormHeldItem: HeldItemId;
  activeWormHeldItemUsed: boolean;
  /** Signature move of the active worm: 'ready', 'armed' (this turn), 'guard' (Baluarte up) or 'used'. */
  activeWormSignature?: 'ready' | 'armed' | 'guard' | 'used';
  activeWormGrudgeTargetName?: string | null;
  activeWormPassiveName: string;
  activeWormPassiveDesc: string;
  activeTeamController: ControllerType;
  selectedWeapon: WeaponId;
  grenadeFuse: number;
  airstrikeDirection: 1 | -1;
  activeTeamAmmo: Record<WeaponId, number>;
  weather: WeatherId;
  nextWeather: WeatherId;
  weatherTurnsLeft: number;
  combosTriggered: number;
  teams: {
    id: string;
    name: string;
    color: string;
    controller: ControllerType;
    totalHp: number;
    maxTotalHp: number;
    aliveCount: number;
    legendaryCharge: number;
    chessClockRemaining?: number;
  }[];
  nearestEnemyType: ElementType | null;
  nearestEnemyName: string | null;
  bannerText: string | null;
  bannerColor: string;
  tickerText: string;
  tickerId: number;
  killCamActive: boolean;
  eventLog: string[];
  combatLog?: CombatLogEntry[];
  matchSummary: MatchSummary | null;
  turnQueue?: TurnQueueEntry[];
  turnsUntilMyTurn?: number | null;
  /** Story mode objectives, alerts and boss bar. */
  story?: StoryHud;
}
