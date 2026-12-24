import { BiomeId, TopographyId } from '../data/biomes';
import { HeldItemId } from '../data/heldItems';
import { PokemonSkinId } from '../data/pokemonSkins';
import { WeaponId } from '../data/weapons';
import { WeatherId } from '../data/weather';
import {
  CrateEntity,
  EngineEvent,
  HudSnapshot,
  HyperBeamState,
  InputState,
  MatchConfig,
  MatchSchemeId,
  MatchSummary,
  ProjectileEntity,
  SpeechBubbleEntity,
  SurfaceZoneEntity,
  TeamState,
  TurnPhase,
  WormEntity,
} from '../engine/types';

export const PROTOCOL_VERSION = 3;
export const CURRENT_SEASON_ID = 'S1-2026';
export const CURRENT_SEASON_NAME = 'Temporada 1 · Liga Kanto';

/** Matchmaking / ranked / party queue modes (always two sides). */
export type OnlineGameMode = '1v1' | '4v4';
/** Room modes: the queue modes plus the private multi-team "custom" room (see src/net/teams). */
export type OnlineRoomMode = OnlineGameMode | 'custom';
export type OnlineQueueType = 'ranked' | 'casual';
export type OnlineRoomPrivacy = 'private' | 'public';
/** Red (0) / Blue (1): only for two-sided features (ranked, matchmaking, parties, tournaments). */
export type OnlineTeamSide = 0 | 1;
/** Lobby team slot: 0..1 in 1v1/4v4, 0..CUSTOM_TEAM_SLOTS-1 in custom rooms. */
export type OnlineTeamIndex = number;
export type ChatChannel = 'all' | 'team';

export interface LobbyPlayerInfo {
  sessionId: string;
  playerId: string;
  name: string;
  skinId: PokemonSkinId;
  heldItem?: HeldItemId;
  teamIndex: OnlineTeamIndex;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  partyCode?: string;
  elo?: number;
  tier?: RankTierInfo;
  pingMs?: number;
  isAccount?: boolean;
}

export interface LobbySettings {
  mode: OnlineRoomMode;
  queueType?: OnlineQueueType;
  privacy: OnlineRoomPrivacy;
  roomCode: string;
  biome: BiomeId;
  topography: TopographyId;
  mapSeed?: number;
  turnTime: number;
  suddenDeathTurn: number;
  crateFrequency: number;
  scheme: MatchSchemeId;
  fillWithBots: boolean;
  chessClockEnabled?: boolean;
  chessClockSeconds?: number;
  chessClockIncrement?: number;
  legendaryEventEnabled?: boolean;
  /** Custom rooms: worms each player brings (1-5; scaled down past CUSTOM_MAX_TOTAL_WORMS). */
  wormsPerPlayer?: number;
  /** Custom rooms: every team gets as many worms as the largest one. */
  balanceTeams?: boolean;
  /** Custom rooms: CPU players per team slot (see src/net/teams). Replaces fillWithBots there. */
  customBots?: number[];
}

export interface OnlineChatMessage {
  id: string;
  senderId?: string;
  senderName: string;
  teamIndex: OnlineTeamIndex | -1;
  channel?: ChatChannel;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface SurrenderVoteState {
  teamIndex: OnlineTeamIndex;
  votes: string[];
  required: number;
  expiresAt: number;
}

export interface TournamentMatchSlot {
  matchId: string;
  roundIndex: number;
  matchIndex: number;
  playerAId: string | null;
  playerAName: string | null;
  playerBId: string | null;
  playerBName: string | null;
  winnerId: string | null;
  status: 'pending' | 'active' | 'done';
}

export interface TournamentBracketState {
  active: boolean;
  size: 4 | 8;
  currentRound: number;
  currentMatchId: string | null;
  championId: string | null;
  championName: string | null;
  matches: TournamentMatchSlot[];
}

export interface LobbySnapshot {
  roomId: string;
  roomCode: string;
  phase: 'lobby' | 'countdown' | 'playing' | 'finished';
  countdownSeconds: number;
  isRankedMatch?: boolean;
  isMatchedRoom?: boolean;
  roomLocked?: boolean;
  spectatorsCount?: number;
  tournament?: TournamentBracketState | null;
  settings: LobbySettings;
  players: LobbyPlayerInfo[];
  hostSessionId: string;
  chat?: OnlineChatMessage[];
  rematchVotes: string[];
  stayAsTeamVotes?: string[];
  surrenderVote?: SurrenderVoteState | null;
  surrenderVotes?: Partial<Record<OnlineTeamIndex, SurrenderVoteState>>;
}

export interface PartyMemberInfo {
  sessionId: string;
  playerId: string;
  name: string;
  skinId: PokemonSkinId;
  isLeader: boolean;
  elo?: number;
  tier?: RankTierInfo;
  pingMs?: number;
}

export interface ReadyCheckState {
  matchTicketId: string;
  mode: OnlineGameMode;
  queueType: OnlineQueueType;
  totalPlayers: number;
  acceptedCount: number;
  myAccepted: boolean;
  expiresAt: number;
  remainingSeconds: number;
}

export interface PartyQueueStatus {
  mode: OnlineGameMode;
  queueType: OnlineQueueType;
  queuedPlayers: number;
  neededPlayers: number;
  waitSeconds: number;
  estimatedWaitSeconds: number;
  eloRange: number;
}

export interface PartySnapshot {
  partyRoomId: string;
  partyCode: string;
  mode: OnlineGameMode;
  queueType: OnlineQueueType;
  leaderSessionId: string;
  members: PartyMemberInfo[];
  queueState: 'idle' | 'searching' | 'ready_check' | 'matched';
  queueStatus: PartyQueueStatus | null;
  readyCheck?: ReadyCheckState | null;
  chat?: OnlineChatMessage[];
}

export interface PublicRoomListing {
  roomId: string;
  roomCode: string;
  mode: OnlineRoomMode;
  playersCount: number;
  maxPlayers: number;
  phase: 'lobby' | 'countdown' | 'playing' | 'finished';
  biome: BiomeId;
  hostName: string;
}

export interface ServerHealthInfo {
  ok: boolean;
  protocolVersion?: number;
  seasonId?: string;
  /** Time (ms) of the last full account wipe: devices with older local progress reset it. */
  progressEpoch?: number;
  activeRooms: number;
  onlinePlayers: number;
  queue1v1: number;
  queue4v4: number;
  uptimeSeconds?: number;
  memoryMb?: number;
  avgTickMs?: number;
  p95TickMs?: number;
  p99TickMs?: number;
  maxTickMs?: number;
  /** Event-loop delay (shared by every room) and process CPU: the real "is the server lagging" signal. */
  loopDelayP50Ms?: number;
  loopDelayP99Ms?: number;
  loopDelayMaxMs?: number;
  cpuPercent?: number;
  /** Admin-only: last server room exceptions (method, message, short stack) for debugging */
  recentRoomErrors?: ReadonlyArray<{ ts: number; roomId: string; method: string; message: string; stack?: string }>;
  /** Admin-only: SQLite statements slow enough to stall room ticks */
  db?: { slowQueryCount: number; recentSlowQueries: ReadonlyArray<{ ts: number; ms: number; sql: string }> };
}

export type TerrainCarveOp =
  | { kind: 'circle'; cx: number; cy: number; radius: number; isFire?: boolean }
  | {
      kind: 'beam';
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      radius: number;
      isFire?: boolean;
      /**
       * The server's terrain support check after this carve: [cx, cy, radius]. Clients replay that
       * exact detachment instead of guessing it (dig and beam weapons check different regions).
       */
      sup?: [number, number, number];
      /**
       * Dig: the server's exact per-tick carves [x0, y0, x1, y1, ...] (integers, same radius).
       * Their rounded endpoints are not collinear, so the straight beam alone misses 1 px slivers.
       */
      seg?: number[];
    }
  | { kind: 'weld'; x: number; y: number; w: number; h: number; rle: number[] }
  /** Rock Girder stamp: replayed with the same stampGirder call (also adds its terrain anchor). */
  | { kind: 'girder'; cx: number; cy: number; a: number };

export interface CompactFallingChunk {
  id: string;
  x: number;
  y: number;
  a: number;
  w: number;
  h: number;
  m: number;
}

export interface SerializedWorm extends Omit<WormEntity, 'dig'> {
  dig: {
    active: boolean;
    remaining: number;
    dirX: number;
    dirY: number;
  };
}

export interface EngineNetworkSnapshot {
  tick: number;
  terrainVersion?: number;
  elapsedTime: number;
  phase: TurnPhase;
  phaseTimer: number;
  turnTimer: number;
  turnCount: number;
  roundCount: number;
  suddenDeathActive: boolean;
  wind: number;
  waterLevel: number;
  activeTeamIndex: number;
  activeWormId: string;
  targetCursorX: number;
  targetCursorY: number;
  usingKeyboardTarget: boolean;
  bannerText: string | null;
  bannerColor: string;
  tickerText: string;
  tickerId: number;
  eventLog: string[];
  killCamTimer: number;
  activeDyingWormId: string | null;
  teams: TeamState[];
  worms: SerializedWorm[];
  projectiles: ProjectileEntity[];
  crates: CrateEntity[];
  speechBubbles: SpeechBubbleEntity[];
  surfaceZones?: SurfaceZoneEntity[];
  weather?: WeatherId;
  nextWeather?: WeatherId;
  weatherTurnsLeft?: number;
  combosTriggered?: number;
  hyperBeam: HyperBeamState | null;
  matchSummary: MatchSummary | null;
}

/**
 * Compact quantized delta snapshot (~10x smaller than full EngineNetworkSnapshot).
 * Only changed fields/entities are sent at 20Hz.
 */
export interface CompactWormDelta {
  id: string;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  f?: 1 | -1;
  a?: number;
  hp?: number;
  al?: boolean;
  dr?: boolean;
  gr?: boolean;
  tu?: boolean;
  sk?: boolean;
  sl?: number;
  wc?: number;
  an?: WormEntity['animState'];
  ht?: number;
  ch?: boolean;
  cr?: number;
  as?: number;
  bc?: boolean;
  dc?: boolean;
  dp?: 'none' | 'countdown';
  dt?: number;
  st?: WormEntity['status'];
  rp?: WormEntity['rope'];
  dg?: SerializedWorm['dig'];
  tx?: number;
  ty?: number;
  ta?: number;
  stm?: number;
  ev?: number;
  evd?: boolean;
  mhp?: number;
  hiu?: boolean;
  /** Held item, when a crate replaced it. */
  hi?: WormEntity['heldItem'];
  /** Signature move bits: 1 used, 2 armed, 4 Baluarte guard. */
  sg?: number;
  sh?: boolean;
  /** Accumulated damage and time left, only on health changes. */
  dmg?: [number, number];
  grg?: string;
  aim?: boolean;
  nm?: string;
  on?: string;
  op?: string;
}

export interface CompactTeamDelta {
  id: string;
  controller?: TeamState['controller'];
  selectedWeapon?: WeaponId;
  grenadeFuse?: number;
  airstrikeDirection?: 1 | -1;
  turnsTaken?: number;
  nextWormIndex?: number;
  ammo?: Record<WeaponId, number>;
  legendaryCharge?: number;
  legendaryTriggered?: boolean;
  chessClockRemaining?: number;
}

export interface EngineDeltaSnapshot {
  d: 1; // discriminator for delta packets
  tk: number;
  tv?: number; // terrainVersion
  et: number;
  ph?: TurnPhase;
  pt?: number;
  tt?: number;
  tc?: number;
  rc?: number;
  sd?: boolean;
  wi?: number;
  wl?: number;
  ati?: number;
  awi?: string;
  tcx?: number;
  tcy?: number;
  ukt?: boolean;
  bt?: string | null;
  bc?: string;
  tx?: string;
  tid?: number;
  el?: string[];
  kct?: number;
  adw?: string | null;
  tm?: CompactTeamDelta[];
  w?: CompactWormDelta[];
  pr?: ProjectileEntity[];
  cr?: CrateEntity[];
  sb?: SpeechBubbleEntity[];
  sz?: SurfaceZoneEntity[];
  wth?: WeatherId;
  nwth?: WeatherId;
  wtl?: number;
  cmb?: number;
  hb?: HyperBeamState | null;
  ms?: MatchSummary | null;
  ev?: EngineEvent[];
  cv?: TerrainCarveOp[];
  fc?: CompactFallingChunk[];
}

export type WireStateSync = EngineNetworkSnapshot | EngineDeltaSnapshot;

export interface MatchInitPayload {
  config: MatchConfig;
  carveHistory: TerrainCarveOp[];
  fromTerrainVersion?: number;
  terrainVersion?: number;
  terrainRle?: number[];
  isRankedMatch?: boolean;
  snapshot: EngineNetworkSnapshot;
  hud: HudSnapshot;
}

export type QuickEmoteId =
  | 'here'
  | 'nice_shot'
  | 'watch_out'
  | 'laugh'
  | 'save_me'
  | 'authority'
  | 'kenny';

export interface QuickEmoteDef {
  id: QuickEmoteId;
  label: string;
  icon: string;
  bubbleText: string;
  color: string;
}

export const QUICK_EMOTES: readonly QuickEmoteDef[] = [
  { id: 'here', label: '¡Aquí!', icon: '🎯', bubbleText: '¡Disparad AQUÍ, pedazo de melones!', color: '#FACC15' },
  { id: 'nice_shot', label: 'Buen tiro', icon: '🔥', bubbleText: '¡Hostia puta, qué pepinazo!', color: '#4ADE80' },
  { id: 'watch_out', label: '¡Cuidado!', icon: '⚠️', bubbleText: '¡Al suelo, que llueve mierda, cabrones!', color: '#F97316' },
  { id: 'laugh', label: '¡Jaja!', icon: '😂', bubbleText: '¡JAJAJA menudo manco, a la llorería!', color: '#38BDF8' },
  { id: 'save_me', label: '¡Sálvame!', icon: '🆘', bubbleText: '¡Sacadme de aquí, hijos de puta!', color: '#EF4444' },
  { id: 'authority', label: 'Autoridad', icon: '👮', bubbleText: '¡RESPETAD MI AUTORIDAD, PRINGAOS!', color: '#A855F7' },
  { id: 'kenny', label: '¡Oh Dios mío!', icon: '💀', bubbleText: '¡Han matado al colega! ¡Hijos de puta!', color: '#FB7185' },
];

export interface MapPingPayload {
  id: string;
  senderId?: string;
  x: number;
  y: number;
  playerName: string;
  teamIndex: OnlineTeamIndex;
  color: string;
  label?: string;
  emoteId?: QuickEmoteId;
  timestamp: number;
  receivedAt?: number;
}

export interface MatchFoundPayload {
  roomId: string;
  roomCode: string;
  mode: OnlineGameMode;
  queueType?: OnlineQueueType;
  teamIndex: OnlineTeamSide;
  partyCode?: string;
}

// Client -> Server message payloads
export interface ClientInputMessage {
  patch: Partial<InputState>;
}

export interface ClientAimMessage {
  wx: number;
  wy: number;
}

export interface ClientSelectWeaponMessage {
  weaponId: WeaponId;
}

export interface ClientSetFuseMessage {
  seconds: number;
}

export interface ClientMapClickMessage {
  wx: number;
  wy: number;
  angle?: number;
}

export interface ClientUpdateProfileMessage {
  name?: string;
  skinId?: PokemonSkinId;
  heldItem?: HeldItemId;
}

export interface ClientUpdateSettingsMessage {
  biome?: BiomeId;
  topography?: TopographyId;
  mapSeed?: number;
  turnTime?: number;
  suddenDeathTurn?: number;
  crateFrequency?: number;
  scheme?: MatchSchemeId;
  fillWithBots?: boolean;
  mode?: OnlineRoomMode;
  chessClockEnabled?: boolean;
  chessClockSeconds?: number;
  chessClockIncrement?: number;
  legendaryEventEnabled?: boolean;
  wormsPerPlayer?: number;
  balanceTeams?: boolean;
  customBots?: number[];
}

export type ServerEngineEventPayload = EngineEvent;

// ==================== ACCOUNTS, FRIENDS, RANKING & RECONNECTION ====================

export type RankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master';

export interface RankTierInfo {
  id: RankTierId;
  label: string;
  color: string;
  minElo: number;
}

export const RANK_TIERS: RankTierInfo[] = [
  { id: 'bronze', label: 'Bronce', color: '#CD7F32', minElo: 0 },
  { id: 'silver', label: 'Plata', color: '#CBD5E1', minElo: 1050 },
  { id: 'gold', label: 'Oro', color: '#FACC15', minElo: 1200 },
  { id: 'platinum', label: 'Platino', color: '#38BDF8', minElo: 1400 },
  { id: 'diamond', label: 'Diamante', color: '#A855F7', minElo: 1600 },
  { id: 'master', label: 'Maestro Liga', color: '#F43F5E', minElo: 1800 },
];

export function getRankTierForElo(elo: number): RankTierInfo {
  let chosen = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (elo >= tier.minElo) chosen = tier;
  }
  return chosen;
}

export function getNextRankTierForElo(elo: number): RankTierInfo | null {
  for (const tier of RANK_TIERS) {
    if (tier.minElo > elo) return tier;
  }
  return null;
}

export interface PlayerModeStats {
  elo: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface AccountPublicProfile {
  id: string;
  username: string;
  displayName: string;
  friendCode: string;
  skinId: PokemonSkinId;
  stats1v1: PlayerModeStats;
  stats4v4: PlayerModeStats;
  totalDamage: number;
  totalKos: number;
  matchesPlayed: number;
  createdAt: number;
}

export interface AuthSessionResponse {
  token: string;
  account: AccountPublicProfile;
  /**
   * One-time password-recovery code (shown ONCE at registration, regeneration or after a recovery).
   * The server only stores its hash: if the player loses it, it cannot be shown again.
   */
  recoveryCode?: string;
}

export interface GuestSessionResponse {
  playerId: string;
  guestId?: string;
  guestToken: string;
}

export type PresenceStatus = 'offline' | 'online' | 'in_party' | 'in_lobby' | 'in_match';

export interface FriendEntry {
  id: string;
  username: string;
  displayName: string;
  friendCode: string;
  skinId: PokemonSkinId;
  elo1v1: number;
  elo4v4: number;
  presence: PresenceStatus;
  presenceDetail?: string;
  joinableKind?: 'party' | 'room';
  joinableCode?: string;
}

export interface FriendRequestEntry {
  userId: string;
  username: string;
  displayName: string;
  skinId: PokemonSkinId;
  createdAt: number;
}

export interface GameInviteEntry {
  id: string;
  fromUserId: string;
  fromName: string;
  fromSkinId: PokemonSkinId;
  kind: 'party' | 'room';
  code: string;
  mode: OnlineRoomMode;
  createdAt: number;
}

export interface FriendsOverviewResponse {
  friends: FriendEntry[];
  incomingRequests: FriendRequestEntry[];
  outgoingRequests: FriendRequestEntry[];
  invites: GameInviteEntry[];
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  skinId: PokemonSkinId;
  elo: number;
  tier: RankTierInfo;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  totalKos: number;
  isMe?: boolean;
}

export interface MatchHistoryRecord {
  id: string;
  mode: OnlineGameMode;
  outcome: 'win' | 'loss' | 'draw';
  eloBefore: number;
  eloAfter: number;
  eloDelta: number;
  damageDealt: number;
  kos: number;
  playedAt: number;
}

export interface MatchRankingDelta {
  playerId: string;
  displayName: string;
  mode: OnlineGameMode;
  outcome: 'win' | 'loss' | 'draw';
  eloBefore: number;
  eloAfter: number;
  eloDelta: number;
  tier: RankTierInfo;
}

export interface ActiveMatchInfo {
  roomId: string;
  roomCode: string;
  mode: OnlineRoomMode;
  teamIndex: OnlineTeamIndex;
  aiCovering: boolean;
}

export interface HubSummaryResponse {
  health: ServerHealthInfo;
  publicRooms: PublicRoomListing[];
  leaderboard: LeaderboardEntry[];
  leaderboardMode: OnlineGameMode;
  account: AccountPublicProfile | null;
  recentMatches: MatchHistoryRecord[];
  friendsOverview: FriendsOverviewResponse | null;
  activeMatch: ActiveMatchInfo | null;
}

/** Weapon and creature counters a client reports after a match (`POST /api/telemetry/balance`). */
export interface BalanceTelemetryReport {
  weapons?: Record<string, { shots: number; totalDamage: number; kos: number }>;
  skins?: Record<string, { picks: number; wins: number; kos: number }>;
  /** What the player just did (registered accounts only) so the server owner can follow it. */
  activity?: {
    mode: string;
    outcome: 'win' | 'loss' | 'draw';
    turns: number;
    damage: number;
    kos: number;
    biome?: string;
    team: string[];
    opponent?: string;
  };
}

/** One registered account in the admin player list (no secrets). */
export interface AdminAccountRow {
  username: string;
  displayName: string;
  createdAt: number;
  lastSeenAt: number;
  matchesPlayed: number;
  totalKos: number;
  elo1v1: number;
  elo4v4: number;
  hasRecoveryCode: boolean;
  offlineMatches: number;
}

/** One entry of the admin activity feed: offline reports and online matches. */
export interface AdminActivityRow {
  username: string;
  displayName: string;
  kind: string;
  detail: Record<string, unknown>;
  at: number;
}
