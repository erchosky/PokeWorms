import { AuthContext, Client, CloseCode, matchMaker, Room } from '@colyseus/core';
import { BIOMES, BiomeId, TOPOGRAPHIES, TopographyId } from '../../src/data/biomes';
import { HELD_ITEMS, HeldItemId } from '../../src/data/heldItems';
import { POKEMON_SKINS, PokemonSkinId } from '../../src/data/pokemonSkins';
import { getSchemeById, MATCH_SCHEMES } from '../../src/data/schemes';
import { WEAPONS, WeaponId } from '../../src/data/weapons';
import { GameEngine } from '../../src/engine/GameEngine';
import { encodeMaskRle } from '../../src/engine/TerrainMask';
import {
  EngineEvent,
  FIXED_DT,
  MatchConfig,
  MatchSchemeId,
  TeamConfig,
  TeamConfigMember,
} from '../../src/engine/types';
import {
  ChatChannel,
  ClientAimMessage,
  ClientInputMessage,
  ClientMapClickMessage,
  ClientSelectWeaponMessage,
  ClientSetFuseMessage,
  ClientUpdateProfileMessage,
  ClientUpdateSettingsMessage,
  getRankTierForElo,
  LobbyPlayerInfo,
  LobbySettings,
  LobbySnapshot,
  MapPingPayload,
  MatchInitPayload,
  MatchRankingDelta,
  OnlineChatMessage,
  OnlineGameMode,
  OnlineQueueType,
  OnlineRoomPrivacy,
  OnlineTeamSide,
  PROTOCOL_VERSION,
  QUICK_EMOTES,
  QuickEmoteId,
  SurrenderVoteState,
  TerrainCarveOp,
} from '../../src/net/protocol';
import { balanceTelemetryStore } from '../balanceTelemetryStore';
import { ExpectedPlayerAssignment } from '../MatchmakerService';
import { presenceRegistry } from '../presenceRegistry';
import { roomRegistry } from '../roomRegistry';
import { connectionGuard } from '../security/ConnectionGuard';
import {
  INTERNAL_MATCHMAKER_TOKEN,
  isMeaningfulInput,
  isReservedDisplayName,
  reconcileLagCompensatedPower,
  resolveRoomAuth,
  RoomMessageGuard,
  sanitizeInputPatch,
  validateWorldCoords,
} from '../security/roomSecurity';
import { TournamentManager } from './TournamentManager';
import {
  sanitizeChatMessage,
  sanitizeDisplayName,
} from '../security/textSanitizer';
import { accountStore, RankedParticipantInput } from '../storage/AccountStore';

interface MatchRoomCreateOptions {
  internalToken?: string;
  mode?: OnlineGameMode;
  queueType?: OnlineQueueType;
  privacy?: OnlineRoomPrivacy;
  roomCode?: string;
  biome?: BiomeId;
  topography?: TopographyId;
  mapSeed?: number;
  turnTime?: number;
  suddenDeathTurn?: number;
  crateFrequency?: number;
  scheme?: MatchSchemeId;
  fillWithBots?: boolean;
  autoStart?: boolean;
  isRankedMatch?: boolean;
  isMatchedRoom?: boolean;
  countdownSeconds?: number;
  expectedAssignments?: ExpectedPlayerAssignment[];
}

interface MatchRoomJoinOptions {
  authToken?: string;
  guestToken?: string;
  playerId?: string;
  name?: string;
  skinId?: PokemonSkinId;
  teamIndex?: OnlineTeamSide;
  partyCode?: string;
  protocolVersion?: number;
  spectate?: boolean;
}

const VALID_SKIN_IDS = new Set<string>(POKEMON_SKINS.map((s) => s.id));
const VALID_ITEM_IDS = new Set<string>(HELD_ITEMS.map((i) => i.id));
const VALID_BIOME_IDS = new Set<string>(BIOMES.map((b) => b.id));
const VALID_TOPO_IDS = new Set<string>(TOPOGRAPHIES.map((t) => t.id));
const VALID_SCHEME_IDS = new Set<string>(MATCH_SCHEMES.map((s) => s.id));
const VALID_WEAPON_IDS = new Set<string>(WEAPONS.map((w) => w.id));
const VALID_EMOTE_IDS = new Set<string>(QUICK_EMOTES.map((e) => e.id));
const MAX_CARVE_HISTORY = 2000;
const MAX_SPECTATORS = 12;

function sanitizeHeldItem(raw: unknown): HeldItemId {
  if (typeof raw === 'string' && VALID_ITEM_IDS.has(raw)) {
    return raw as HeldItemId;
  }
  return 'none';
}

function sanitizeSkinId(raw: unknown): PokemonSkinId {
  if (typeof raw === 'string' && VALID_SKIN_IDS.has(raw)) {
    return raw as PokemonSkinId;
  }
  return POKEMON_SKINS[Math.floor(Math.random() * POKEMON_SKINS.length)].id;
}

function sanitizePlayerName(raw: unknown, fallback: string): string {
  return sanitizeDisplayName(raw, fallback);
}

function maxPerTeamFor(mode: OnlineGameMode): number {
  return mode === '1v1' ? 1 : 4;
}

function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

export class PokeMatchRoom extends Room {
  private settings!: LobbySettings;
  private phase: 'lobby' | 'countdown' | 'playing' | 'finished' = 'lobby';
  private countdownSeconds: number = 0;
  private defaultCountdownSeconds: number = 3;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private autoStartGraceTimer: ReturnType<typeof setTimeout> | null = null;

  private players = new Map<string, LobbyPlayerInfo>(); // keyed by playerId
  private sessionToPlayerId = new Map<string, string>();
  private spectators = new Map<string, { playerId: string; name: string }>(); // sessionId -> read-only spectator
  private tournament = new TournamentManager();
  private playerChargeStartMs = new Map<string, number>();
  private cachedTerrainRleVersion = -1;
  private cachedTerrainRle: number[] | null = null;
  private expectedAssignments = new Map<string, ExpectedPlayerAssignment>();
  private autoStartRoom: boolean = false;
  private isMatchedRoom: boolean = false;
  private isRankedMatch: boolean = false;
  private matchHadBots: boolean = false;
  private participatingPlayerIds = new Set<string>();
  private hostSessionId: string = '';

  private chat: OnlineChatMessage[] = [];
  private chatSeq = 1;
  private pingSeq = 1;
  private rematchVotes = new Set<string>();
  private stayAsTeamVotes = new Set<string>();
  private stayPartyInfoByTeam: Record<OnlineTeamSide, { partyRoomId: string; partyCode: string } | null> = {
    0: null,
    1: null,
  };
  private stayPartyCreatingByTeam: Record<OnlineTeamSide, boolean> = { 0: false, 1: false };
  private surrenderVotes: Record<OnlineTeamSide, SurrenderVoteState | null> = { 0: null, 1: null };
  private surrenderTimers: Record<OnlineTeamSide, ReturnType<typeof setTimeout> | null> = {
    0: null,
    1: null,
  };
  private endedBySurrender: boolean = false;
  private matchExceptionCount: number = 0;
  private lastFootstepBroadcastAt: number = 0;
  private surrenderedTeamIndex: OnlineTeamSide | null = null;
  /** Humans for whom the CPU actually played at least one turn this match (disconnect / AFK cover). */
  private cpuCoveredPlayerIds = new Set<string>();

  private engine: GameEngine | null = null;
  private carveHistory: TerrainCarveOp[] = [];
  private carveHistoryStartVersion: number = 0;
  private pendingCarves: TerrainCarveOp[] = [];
  private pendingEvents: EngineEvent[] = [];
  private simTick: number = 0;
  private simAccumulator: number = 0;
  private lastBroadcastPhase: string = '';
  private lastRankingDeltas: MatchRankingDelta[] = [];
  private emptyMatchDisposeTimer: ReturnType<typeof setTimeout> | null = null;
  private finishedEngineCleanupTimer: ReturnType<typeof setTimeout> | null = null;
  private pingBroadcastCounter: number = 0;

  // Per-client rate limit & security tracking
  private rateTimestamps = new Map<string, number>();
  private rateWindows = new Map<string, { count: number; resetAt: number }>();
  private messageGuard = new RoomMessageGuard();
  private sessionIp = new Map<string, string>();
  private sessionGuestToken = new Map<string, string>();
  private creatorKey?: string;
  private originalHostPlayerId?: string;
  private matchStartedAt: number = 0;
  private abandonedPlayerIds = new Set<string>();
  private disconnectedAtByPlayerId = new Map<string, number>();
  private recentlyLeftLobby = new Map<string, number>();
  private lastJoinLeaveChatAt = new Map<string, number>();
  private afkTimeouts = new Map<string, number>();
  private afkTakenOverIds = new Set<string>();
  private turnHadHumanInput: boolean = false;
  private lastTrackedTurnNumber: number = -1;
  private lastTurnOwnerPlayerId: string | undefined = undefined;
  private roomLocked: boolean = false;
  private serverPingProbe = new Map<string, { token: number; sentAt: number }>();
  private pingProbeSeq = 1;
  private initialMatchInitSent = new Set<string>();

  override onCreate(options: MatchRoomCreateOptions = {}): void {
    // SECURITY FIX: Only MatchmakerService (authenticated with INTERNAL_MATCHMAKER_TOKEN) may set
    // ranked/matched/autoStart/expectedAssignments flags! Untrusted clients can NEVER forge Ranked matches.
    const isInternalMatchmaker = options.internalToken === INTERNAL_MATCHMAKER_TOKEN;
    const mode: OnlineGameMode = options.mode === '1v1' ? '1v1' : '4v4';
    const privacy: OnlineRoomPrivacy = isInternalMatchmaker
      ? 'private'
      : options.privacy === 'public'
        ? 'public'
        : 'private';
    const roomCode = roomRegistry.allocateMatchCode(this.roomId);

    // Reserve separate slots for up to MAX_SPECTATORS so spectators NEVER steal player slots!
    this.maxClients = maxPerTeamFor(mode) * 2 + MAX_SPECTATORS;
    this.autoStartRoom = isInternalMatchmaker && Boolean(options.autoStart);
    this.isMatchedRoom = isInternalMatchmaker && Boolean(options.isMatchedRoom || options.autoStart);
    this.isRankedMatch = isInternalMatchmaker && Boolean(options.isRankedMatch);
    this.defaultCountdownSeconds =
      isInternalMatchmaker &&
      typeof options.countdownSeconds === 'number' &&
      Number.isFinite(options.countdownSeconds)
        ? Math.max(1, Math.min(5, Math.round(options.countdownSeconds)))
        : process.env.VITEST
          ? 1
          : 3;

    // SECURITY FIX: Enforce Colyseus setPrivate(true) on private/matched rooms so client.join('poke_match')
    // can NEVER drop strangers into private rooms!
    if (privacy === 'private' || this.isMatchedRoom) {
      void this.setPrivate(true);
    }

    if (isInternalMatchmaker && Array.isArray(options.expectedAssignments)) {
      for (const a of options.expectedAssignments) {
        this.expectedAssignments.set(a.playerId, a);
      }
    }

    const randomBiome = BIOMES[Math.floor(Math.random() * BIOMES.length)].id;
    const randomTopo = TOPOGRAPHIES[Math.floor(Math.random() * TOPOGRAPHIES.length)].id;
    const safeScheme: MatchSchemeId =
      typeof options.scheme === 'string' && VALID_SCHEME_IDS.has(options.scheme)
        ? (options.scheme as MatchSchemeId)
        : 'classic';

    this.settings = {
      mode,
      queueType: this.isRankedMatch ? 'ranked' : 'casual',
      privacy,
      roomCode,
      biome: options.biome && VALID_BIOME_IDS.has(options.biome) ? options.biome : randomBiome,
      topography:
        options.topography && VALID_TOPO_IDS.has(options.topography)
          ? options.topography
          : randomTopo,
      mapSeed:
        typeof options.mapSeed === 'number' && Number.isFinite(options.mapSeed)
          ? Math.floor(Math.abs(options.mapSeed))
          : randomSeed(),
      turnTime:
        typeof options.turnTime === 'number' && Number.isFinite(options.turnTime)
          ? Math.max(15, Math.min(60, Math.round(options.turnTime)))
          : 35,
      suddenDeathTurn:
        typeof options.suddenDeathTurn === 'number' && Number.isFinite(options.suddenDeathTurn)
          ? Math.max(0, Math.min(25, Math.round(options.suddenDeathTurn)))
          : 12,
      crateFrequency:
        typeof options.crateFrequency === 'number' && Number.isFinite(options.crateFrequency)
          ? Math.max(0, Math.min(5, Math.round(options.crateFrequency)))
          : 2,
      scheme: safeScheme,
      fillWithBots:
        typeof options.fillWithBots === 'boolean' ? options.fillWithBots : !this.isRankedMatch,
      chessClockEnabled: this.isRankedMatch,
      chessClockSeconds: 180,
      chessClockIncrement: 8,
      legendaryEventEnabled: true,
    };

    roomRegistry.registerKickHandler(this.roomId, {
      kickPlayer: (playerId, reason) => this.kickPlayerById(playerId, reason),
      kickIp: (ip, reason) => this.kickClientsByIp(ip, reason),
      isMatchInProgress: () => this.phase === 'playing' && this.engine !== null,
      notifyDraining: () => {
        if (this.phase === 'countdown') this.cancelCountdown();
        this.pushChat(
          undefined,
          'Sistema',
          -1,
          this.phase === 'playing'
            ? '⚠️ El servidor se reiniciará en cuanto termine esta partida (podéis acabarla con normalidad).'
            : '⚠️ El servidor se va a reiniciar: no se pueden empezar partidas nuevas ahora mismo.',
          true,
        );
        this.broadcastLobbyState();
      },
    });

    void this.setMetadata({
      roomCode,
      mode,
      privacy,
      isMatchedRoom: this.isMatchedRoom,
    });

    this.registerMessageHandlers();
    this.setSimulationInterval((deltaMs) => this.onSimulationFrame(deltaMs), 1000 / 60);
    this.syncRegistry();

    if (this.autoStartRoom) {
      this.scheduleMatchedGraceStart(15_000);
    }
  }

  private scheduleMatchedGraceStart(delayMs: number): void {
    if (this.autoStartGraceTimer) clearTimeout(this.autoStartGraceTimer);
    this.autoStartGraceTimer = setTimeout(() => {
      this.autoStartGraceTimer = null;
      try {
        if (this.phase === 'lobby' && this.players.size > 0) {
          const wasRanked = this.isRankedMatch;
          this.settings.fillWithBots = true;
          this.isRankedMatch = false;
          this.settings.queueType = 'casual';
          if (wasRanked) {
            this.pushChat(
              undefined,
              'Sistema',
              -1,
              '⚠️ Un jugador no conectó a tiempo: la partida pasa a CASUAL (sin cambios de ELO) con bots cubriendo su hueco.',
              true,
            );
          }
          this.beginCountdown(this.defaultCountdownSeconds);
        }
      } catch (err) {
        console.error(`[PokeMatchRoom ${this.roomId}] autoStartGraceTimer error:`, err);
      }
    }, delayMs);
  }

  private kickPlayerById(playerId: string, reason: string): void {
    const p = this.players.get(playerId);
    if (p) {
      const c = this.clients.find((cl) => cl.sessionId === p.sessionId);
      c?.send('room_error', { message: reason });
      c?.leave(4009, reason);
    }
    // Also kick if the banned/revoked account is watching as a Spectator!
    for (const [sid, spec] of this.spectators.entries()) {
      if (spec.playerId === playerId) {
        const c = this.clients.find((cl) => cl.sessionId === sid);
        c?.send('room_error', { message: reason });
        c?.leave(4009, reason);
      }
    }
  }

  private kickClientsByIp(ip: string, reason: string): void {
    for (const [sid, cip] of this.sessionIp.entries()) {
      if (cip === ip) {
        const c = this.clients.find((cl) => cl.sessionId === sid);
        c?.send('room_error', { message: reason });
        c?.leave(4009, reason);
      }
    }
  }

  override onUncaughtException(err: Error, methodName: string): void {
    if (methodName === 'onAuth') return;
    // Root cause (Colyseus wraps the original error) with a short stack for debugging — never raw client objects/tokens
    const cause = (err as Error & { cause?: unknown }).cause instanceof Error
      ? ((err as Error & { cause?: Error }).cause as Error)
      : err;
    const stackHead = typeof cause.stack === 'string' ? cause.stack.split('\n').slice(0, 6).join(' | ') : '';
    console.error(
      `[${new Date().toISOString()}] [PokeMatchRoom ${this.roomId}] Uncaught exception in ${methodName}: ${cause.message} ${stackHead}`,
    );
    roomRegistry.recordRoomError(this.roomId, methodName, cause);

    // Colyseus 0.18 reports simulation ticks as 'setTimestep' / 'setFixedTimestep' (old names kept for safety)
    const isFatalLifecycle =
      methodName === 'onCreate' ||
      methodName === 'onDispose' ||
      methodName === 'setTimestep' ||
      methodName === 'setFixedTimestep' ||
      methodName === 'setSimulationInterval' ||
      methodName === 'onSimulationInterval';
    if (isFatalLifecycle) {
      this.abortMatchAfterError('La sala encontró un error interno inesperado y se cerrará.', true);
      return;
    }

    if (methodName === 'onMessage' && this.phase === 'playing' && this.engine) {
      this.matchExceptionCount += 1;
      const offender = (err as Error & { client?: Client }).client;
      offender?.send('room_error', { message: 'Acción rechazada por un error interno del servidor.' });
      // A handler that threw half-way may have left the simulation inconsistent: verify it,
      // and void the match (no ELO change) instead of letting a corrupted game continue.
      const problem = this.engine.findStateCorruption();
      if (problem || this.matchExceptionCount >= 5) {
        console.error(
          `[PokeMatchRoom ${this.roomId}] Voiding match after message exception: ${problem ?? 'too many exceptions'}`,
        );
        this.abortMatchAfterError(
          'La partida se ha anulado por un error interno del servidor (no cuenta para el ranking).',
          false,
        );
      }
    }
  }

  /** Ends the current match without results/ELO after an internal error. */
  private abortMatchAfterError(message: string, closeRoom: boolean): void {
    this.engine = null;
    this.phase = 'finished';
    this.autoDispose = true;
    this.clearSurrenderTimers();
    presenceRegistry.clearActiveMatchesForRoom(this.roomId);
    this.broadcast('room_error', { message });
    if (closeRoom) void this.disconnect();
  }

  private allowCooldown(key: string, minMs: number): boolean {
    const now = Date.now();
    const last = this.rateTimestamps.get(key) ?? 0;
    if (now - last < minMs) return false;
    this.rateTimestamps.set(key, now);
    return true;
  }

  private allowWindow(key: string, maxPerSec: number): boolean {
    const now = Date.now();
    const rec = this.rateWindows.get(key);
    if (!rec || now >= rec.resetAt) {
      this.rateWindows.set(key, { count: 1, resetAt: now + 1000 });
      return true;
    }
    rec.count += 1;
    return rec.count <= maxPerSec;
  }

  private registerMessageHandlers(): void {
    this.onMessage('ping', (client, msg: { t?: number }) => {
      const player = this.getPlayerByClient(client);
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'ping', { ip, userId: player?.playerId })) return;
      const safeT =
        typeof msg?.t === 'number' && Number.isFinite(msg.t) ? Math.floor(msg.t) : Date.now();
      // Issue a fresh server-side probe token in pong; client immediately replies with `ping_ack`
      // so the server measures true tamper-proof round-trip RTT!
      const probe = this.pingProbeSeq++;
      this.serverPingProbe.set(client.sessionId, { token: probe, sentAt: Date.now() });
      client.send('pong', { t: safeT, probe });
    });

    this.onMessage<{ probe?: number }>('ping_ack', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      const player = this.getPlayerByClient(client);
      if (!player || typeof msg.probe !== 'number') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'ping_ack', { ip, userId: player.playerId })) return;
      const pending = this.serverPingProbe.get(client.sessionId);
      if (pending && pending.token === msg.probe) {
        this.serverPingProbe.delete(client.sessionId);
        player.pingMs = Math.max(1, Math.min(999, Math.round(Date.now() - pending.sentAt)));
      }
    });

    this.onMessage<{ includeChat?: boolean; knownTerrainVersion?: number }>(
      'request_state',
      (client, msg) => {
        const ip = this.sessionIp.get(client.sessionId);
        const pid = this.sessionToPlayerId.get(client.sessionId);
        if (!this.messageGuard.checkMessage(client, 'request_state', { ip, userId: pid })) return;
        const safeMsg = msg && typeof msg === 'object' ? msg : {};
        if (pid) {
          client.send('session_identity', {
            playerId: pid,
            guestToken: this.sessionGuestToken.get(client.sessionId),
          });
        }
        const includeChat = safeMsg.includeChat !== false;
        const player = pid ? this.players.get(pid) : undefined;
        client.send('lobby_state', this.getLobbySnapshot(includeChat, player?.teamIndex));
        if (this.engine && (this.phase === 'playing' || this.phase === 'finished')) {
          const knownTv =
            typeof safeMsg.knownTerrainVersion === 'number' &&
            Number.isFinite(safeMsg.knownTerrainVersion)
              ? Math.floor(safeMsg.knownTerrainVersion)
              : undefined;
          this.sendMatchInitToClient(client, knownTv);
        }
        if (this.phase === 'finished' && this.lastRankingDeltas.length > 0) {
          client.send('ranking_update', this.lastRankingDeltas);
        }
      },
    );

    this.onMessage<ClientUpdateProfileMessage>('update_profile', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      const player = this.getPlayerByClient(client);
      if (!player || this.phase === 'playing') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
      if (msg.name !== undefined && !player.isAccount) {
        const candidate = sanitizePlayerName(msg.name, player.name);
        if (!isReservedDisplayName(candidate)) {
          player.name = candidate;
          this.tournament.updatePlayerName(player.playerId, candidate);
        }
      }
      if (msg.skinId !== undefined) {
        player.skinId = sanitizeSkinId(msg.skinId);
      }
      if (msg.heldItem !== undefined) {
        player.heldItem = sanitizeHeldItem(msg.heldItem);
      }
      this.broadcastLobbyState();
    });

    this.onMessage<{ teamIndex?: OnlineTeamSide }>('switch_team', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      const player = this.getPlayerByClient(client);
      if (!player || this.phase !== 'lobby' || this.isMatchedRoom) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
      const targetTeam: OnlineTeamSide = msg.teamIndex === 1 ? 1 : 0;
      if (player.teamIndex === targetTeam) return;
      const maxPerTeam = maxPerTeamFor(this.settings.mode);
      const countInTarget = this.getTeamPlayers(targetTeam).length;
      if (countInTarget >= maxPerTeam) {
        client.send('room_error', { message: 'Ese equipo ya está completo.' });
        return;
      }
      player.teamIndex = targetTeam;
      player.ready = false;
      this.broadcastLobbyState();
    });

    this.onMessage('toggle_ready', (client) => {
      const player = this.getPlayerByClient(client);
      if (!player || this.phase !== 'lobby') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
      player.ready = !player.ready;
      this.broadcastLobbyState();

      // Real "Ready": auto-start countdown when all connected human players (>= 2) are ready!
      const connected = Array.from(this.players.values()).filter((p) => p.connected);
      if (
        connected.length >= 2 &&
        connected.every((p) => p.ready) &&
        this.validateCanStart() === null
      ) {
        this.pushChat(
          undefined,
          'Sistema',
          -1,
          '✅ ¡Todos listos! Arrancando cuenta atrás...',
          true,
        );
        this.beginCountdown(this.defaultCountdownSeconds);
      }
    });

    this.onMessage<ClientUpdateSettingsMessage>('update_settings', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (client.sessionId !== this.hostSessionId || this.phase !== 'lobby' || this.isMatchedRoom) {
        return;
      }
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;

      if (msg.mode && (msg.mode === '1v1' || msg.mode === '4v4') && msg.mode !== this.settings.mode) {
        if (this.tournament.isActive()) {
          client.send('room_error', { message: 'No puedes cambiar el modo mientras haya un torneo en curso.' });
        } else {
          const nextMax = maxPerTeamFor(msg.mode) * 2;
          if (this.players.size <= nextMax) {
            this.settings.mode = msg.mode;
            this.maxClients = nextMax + MAX_SPECTATORS;
            this.rebalanceTeamsForMode();
          }
        }
      }
      if (msg.biome && VALID_BIOME_IDS.has(msg.biome)) {
        this.settings.biome = msg.biome;
      }
      if (msg.topography && VALID_TOPO_IDS.has(msg.topography)) {
        this.settings.topography = msg.topography;
      }
      if (typeof msg.mapSeed === 'number' && Number.isFinite(msg.mapSeed)) {
        this.settings.mapSeed = Math.floor(Math.abs(msg.mapSeed)) || randomSeed();
      }
      if (typeof msg.turnTime === 'number' && Number.isFinite(msg.turnTime)) {
        this.settings.turnTime = Math.max(15, Math.min(60, Math.round(msg.turnTime)));
      }
      if (typeof msg.suddenDeathTurn === 'number' && Number.isFinite(msg.suddenDeathTurn)) {
        this.settings.suddenDeathTurn = Math.max(0, Math.min(25, Math.round(msg.suddenDeathTurn)));
      }
      if (typeof msg.crateFrequency === 'number' && Number.isFinite(msg.crateFrequency)) {
        this.settings.crateFrequency = Math.max(0, Math.min(5, Math.round(msg.crateFrequency)));
      }
      if (msg.scheme) {
        const def = getSchemeById(msg.scheme);
        this.settings.scheme = def.id;
        this.settings.turnTime = def.turnTime;
        this.settings.suddenDeathTurn = def.suddenDeathTurn;
        this.settings.crateFrequency = def.crateFrequency;
      }
      if (typeof msg.fillWithBots === 'boolean') {
        this.settings.fillWithBots = msg.fillWithBots;
      }
      if (typeof msg.chessClockEnabled === 'boolean') {
        this.settings.chessClockEnabled = msg.chessClockEnabled;
      }
      if (typeof msg.chessClockSeconds === 'number' && Number.isFinite(msg.chessClockSeconds)) {
        this.settings.chessClockSeconds = Math.max(60, Math.min(600, Math.round(msg.chessClockSeconds)));
      }
      if (typeof msg.chessClockIncrement === 'number' && Number.isFinite(msg.chessClockIncrement)) {
        this.settings.chessClockIncrement = Math.max(0, Math.min(30, Math.round(msg.chessClockIncrement)));
      }
      if (typeof msg.legendaryEventEnabled === 'boolean') {
        this.settings.legendaryEventEnabled = msg.legendaryEventEnabled;
      }

      this.syncRegistry();
      this.broadcastLobbyState();
    });

    this.onMessage('start_match', (client) => {
      if (client.sessionId !== this.hostSessionId) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      // Block host forcing a rematch in matched/ranked rooms without player rematch votes!
      if (this.phase === 'finished' && (this.isMatchedRoom || this.isRankedMatch)) {
        client.send('room_error', { message: 'Usa el voto de revancha o vuelve al hub para otra partida.' });
        return;
      }
      if (this.phase !== 'lobby' && this.phase !== 'finished') return;
      const err = this.validateCanStart();
      if (err) {
        client.send('room_error', { message: err });
        return;
      }
      this.beginCountdown(this.defaultCountdownSeconds);
    });

    // Host protection controls for private/custom lobbies: kick (players OR spectators) & lock
    this.onMessage<{ playerId?: string }>('kick_player', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (client.sessionId !== this.hostSessionId || this.isMatchedRoom || this.phase !== 'lobby') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      if (typeof msg.playerId !== 'string') return;
      const target = this.players.get(msg.playerId);
      if (target) {
        if (target.sessionId === this.hostSessionId) return;
        if (this.originalHostPlayerId && target.playerId === this.originalHostPlayerId) {
          client.send('room_error', { message: 'No puedes expulsar al creador original de la sala.' });
          return;
        }
        // Room-scoped kick ONLY: never revoke global guest identity or block household IP!
        this.messageGuard.markKicked(target.playerId, undefined, false);
        const targetClient = this.clients.find((c) => c.sessionId === target.sessionId);
        targetClient?.send('room_error', { message: 'Has sido expulsado de la sala por el anfitrión.' });
        targetClient?.leave(4009, 'Kicked by host');
        return;
      }
      // Allow host to kick spectators by playerId (also short guest-IP block so kicked guest spectator can't instantly rejoin with new tab!)
      for (const [sid, spec] of this.spectators.entries()) {
        if (spec.playerId === msg.playerId) {
          const specIp = this.sessionIp.get(sid);
          this.messageGuard.markKicked(spec.playerId, specIp, false);
          const targetClient = this.clients.find((c) => c.sessionId === sid);
          targetClient?.send('room_error', { message: 'Has sido expulsado de la sala por el anfitrión.' });
          targetClient?.leave(4009, 'Kicked by host');
          return;
        }
      }
    });

    this.onMessage<{ locked?: boolean }>('set_locked', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (client.sessionId !== this.hostSessionId || this.isMatchedRoom || this.phase !== 'lobby') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      this.roomLocked = Boolean(msg.locked);
      if (this.roomLocked && this.spectators.size > 0) {
        for (const sid of Array.from(this.spectators.keys())) {
          const specClient = this.clients.find((c) => c.sessionId === sid);
          specClient?.send('room_error', { message: 'El anfitrión ha bloqueado la sala.' });
          specClient?.leave(4009, 'Room locked');
        }
      }
      this.syncRegistry();
      this.broadcastLobbyState();
    });

    this.onMessage('reclaim_control', (client) => {
      if (this.phase !== 'playing' || !this.engine) return;
      const player = this.getPlayerByClient(client);
      if (!player) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
      this.reclaimPlayerControl(player);
    });

    this.onMessage('return_to_lobby', (client) => {
      if (client.sessionId !== this.hostSessionId) return;
      if (this.phase !== 'finished' || this.isMatchedRoom || this.isRankedMatch) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      this.resetToLobby();
    });

    this.onMessage('start_tournament', (client) => {
      if (client.sessionId !== this.hostSessionId || this.isMatchedRoom || this.phase !== 'lobby') return;
      if (this.settings.privacy === 'public') {
        client.send('room_error', { message: 'Los torneos solo se pueden iniciar en salas privadas.' });
        return;
      }
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      const connected = Array.from(this.players.values())
        .filter((p) => p.connected)
        .map((p) => ({ playerId: p.playerId, name: p.name, elo: p.elo }));
      const res = this.tournament.start(connected);
      if (!res.ok) {
        client.send('room_error', { message: res.error });
        return;
      }
      this.tournament.setPreviousRoomSettings(this.settings.mode, this.settings.fillWithBots);
      this.settings.mode = '1v1';
      this.settings.fillWithBots = false;
      const cur = this.tournament.getCurrentMatch();
      const byeNote = res.byeCount > 0 ? ` (${res.byeCount} pase(s) directo(s) BYE por ranking ELO)` : '';
      this.pushChat(
        undefined,
        'Sistema',
        -1,
        `🏆 ¡Torneo casual de ${res.state.size} plazas iniciado${byeNote}! Primer cruce: ${cur?.playerAName ?? '?'} vs ${cur?.playerBName ?? '?'}.`,
        true,
      );
      this.broadcastLobbyState();
    });

    this.onMessage('cancel_tournament', (client) => {
      if (client.sessionId !== this.hostSessionId || this.isMatchedRoom) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      if (!this.tournament.getSnapshot()) return;
      const prev = this.tournament.getPreviousRoomSettings();
      this.tournament.reset();
      if (prev) {
        this.settings.mode = prev.mode;
        this.settings.fillWithBots = prev.fillWithBots;
        this.maxClients = maxPerTeamFor(prev.mode) * 2 + MAX_SPECTATORS;
      }
      this.pushChat(
        undefined,
        'Sistema',
        -1,
        '🏆 El anfitrión ha cancelado el torneo (la partida en curso continúa como casual).',
        true,
      );
      this.broadcastLobbyState();
    });

    this.onMessage('rematch_vote', (client) => {
      const player = this.getPlayerByClient(client);
      if (!player || this.phase !== 'finished') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
      this.rematchVotes.add(player.playerId);
      this.broadcastLobbyState();

      const connectedPlayers: LobbyPlayerInfo[] = [];
      for (const p of this.players.values()) {
        if (p.connected) connectedPlayers.push(p);
      }
      if (
        connectedPlayers.length > 0 &&
        connectedPlayers.every((p) => this.rematchVotes.has(p.playerId)) &&
        this.validateCanStart() === null
      ) {
        this.settings.mapSeed = randomSeed();
        this.beginCountdown(this.defaultCountdownSeconds);
      }
    });

    this.onMessage('stay_as_team', async (client) => {
      const player = this.getPlayerByClient(client);
      if (!player || this.phase !== 'finished') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
      const side = player.teamIndex;
      this.stayAsTeamVotes.add(player.playerId);
      this.broadcastLobbyState();

      // If this team's post-match party already exists, immediately invite this 3rd/4th teammate too!
      const existingParty = this.stayPartyInfoByTeam[side];
      if (existingParty) {
        client.send('stay_party_created', {
          partyRoomId: existingParty.partyRoomId,
          partyCode: existingParty.partyCode,
          mode: this.settings.mode,
        });
        return;
      }
      if (this.stayPartyCreatingByTeam[side]) return;

      const teammates: LobbyPlayerInfo[] = [];
      let teamVoteCount = 0;
      for (const p of this.players.values()) {
        if (p.connected && p.teamIndex === side) {
          teammates.push(p);
          if (this.stayAsTeamVotes.has(p.playerId)) teamVoteCount++;
        }
      }
      if (teamVoteCount >= Math.min(2, teammates.length)) {
        this.stayPartyCreatingByTeam[side] = true;
        try {
          const partyCache = await matchMaker.createRoom('party_lobby', {
            mode: this.settings.mode,
            queueType: this.settings.queueType ?? 'casual',
          });
          const partyCode =
            roomRegistry.getMatchCodeForRoom(partyCache.roomId) ??
            (partyCache.metadata?.partyCode as string | undefined) ??
            '';
          this.stayPartyInfoByTeam[side] = { partyRoomId: partyCache.roomId, partyCode };
          for (const c of this.clients) {
            const p = this.getPlayerByClient(c);
            if (p && p.teamIndex === side && this.stayAsTeamVotes.has(p.playerId)) {
              c.send('stay_party_created', {
                partyRoomId: partyCache.roomId,
                partyCode,
                mode: this.settings.mode,
              });
            }
          }
        } catch (err) {
          console.error('[PokeMatchRoom] Error creando grupo post-partida:', err);
        } finally {
          this.stayPartyCreatingByTeam[side] = false;
        }
      }
    });

    this.onMessage('surrender_vote', (client) => {
      if (this.phase !== 'playing' || !this.engine) return;
      const player = this.getPlayerByClient(client);
      if (!player || !this.participatingPlayerIds.has(player.playerId)) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;

      // In tournament matches, map side strictly to active bracket slot (never lobby teamIndex!)
      let side: OnlineTeamSide = player.teamIndex;
      if (this.tournament.isActive()) {
        if (!this.tournament.isActiveDuelist(player.playerId)) return;
        const cur = this.tournament.getCurrentMatch();
        if (!cur) return;
        side = cur.playerAId === player.playerId ? 0 : 1;
      }
      const now = Date.now();
      let eligibleHumans = 0;
      if (this.tournament.isActive()) {
        eligibleHumans = 1;
      } else {
        for (const p of this.players.values()) {
          if (p.teamIndex !== side || !this.participatingPlayerIds.has(p.playerId)) continue;
          if (p.connected) {
            eligibleHumans++;
          } else if (!this.abandonedPlayerIds.has(p.playerId)) {
            const droppedAt = this.disconnectedAtByPlayerId.get(p.playerId) ?? 0;
            if (now - droppedAt < 30_000) eligibleHumans++;
          }
        }
      }
      const required = Math.max(1, Math.ceil(eligibleHumans * 0.75));
      let vote = this.surrenderVotes[side];

      if (!vote) {
        if (this.surrenderTimers[side]) clearTimeout(this.surrenderTimers[side]!);
        vote = {
          teamIndex: side,
          votes: [player.playerId],
          required,
          expiresAt: now + 20_000,
        };
        this.surrenderVotes[side] = vote;
        this.pushChat(
          undefined,
          'Sistema',
          side,
          `🏳️ ${player.name} propone rendición (1/${required}).`,
          true,
          undefined,
          'team',
        );
        this.surrenderTimers[side] = setTimeout(() => {
          try {
            this.surrenderVotes[side] = null;
            this.surrenderTimers[side] = null;
            this.broadcastLobbyState();
          } catch {
            // ignore
          }
        }, 20_000);
      } else {
        vote.required = required;
        if (!vote.votes.includes(player.playerId)) {
          vote.votes.push(player.playerId);
        }
      }

      if (vote.votes.length >= vote.required) {
        const losingTeamId = side === 0 ? 'team_1' : 'team_2';
        if (this.surrenderTimers[side]) {
          clearTimeout(this.surrenderTimers[side]!);
          this.surrenderTimers[side] = null;
        }
        this.surrenderVotes[side] = null;
        this.endedBySurrender = true;
        this.surrenderedTeamIndex = side;
        this.pushChat(
          undefined,
          'Sistema',
          -1,
          `🏳️ El ${side === 0 ? 'Equipo Rojo' : 'Equipo Azul'} se ha rendido.`,
          true,
        );
        this.engine.forceTeamDefeat(losingTeamId);
      }

      this.broadcastLobbyState();
    });

    this.onMessage<{ text?: string; channel?: ChatChannel }>('chat', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      const player = this.getPlayerByClient(client);
      if (!player || typeof msg.text !== 'string') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'chat', { ip, userId: player.playerId })) {
        return;
      }
      const clean = sanitizeChatMessage(msg.text);
      if (!clean) return;
      if (this.messageGuard.isDuplicateChatSpam(client.sessionId, clean)) return;
      const channel: ChatChannel = msg.channel === 'team' ? 'team' : 'all';
      this.pushChat(player.playerId, player.name, player.teamIndex, clean, false, undefined, channel);
    });

    this.onMessage<{ emoteId: QuickEmoteId; wx?: number; wy?: number }>('emote', (client, msg) => {
      if (this.phase !== 'playing' || !this.engine) return;
      if (!this.allowCooldown(`${client.sessionId}:emote`, 1200)) return;
      const player = this.getPlayerByClient(client);
      if (!player) return;
      const def = QUICK_EMOTES.find((e) => e.id === msg?.emoteId);
      if (!def) return;

      this.engine.spawnPlayerEmote(player.playerId, def.bubbleText, def.color);

      if (msg.wx !== undefined || msg.wy !== undefined) {
        const ip = this.sessionIp.get(client.sessionId);
        const coords = validateWorldCoords(msg.wx, msg.wy, {
          ip,
          userId: player.playerId,
          messageType: 'emote',
        });
        if (coords) {
          this.broadcastTeamPing(player, coords.wx, coords.wy, `${def.icon} ${def.label}`, def.id);
        }
      }
    });

    // ==================== AUTHORITATIVE GAMEPLAY COMMANDS ====================

    this.onMessage<ClientInputMessage>('input', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (this.phase !== 'playing' || !this.engine) return;
      const player = this.getPlayerByClient(client);
      if (!player) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'input', { ip, userId: player.playerId })) {
        return;
      }
      if (msg.patch && typeof msg.patch === 'object') {
        const safePatch = sanitizeInputPatch(msg.patch, false);
        if (!safePatch) return;
        if (this.afkTakenOverIds.has(player.playerId) && isMeaningfulInput(safePatch)) {
          this.reclaimPlayerControl(player);
        }
        if (!this.engine.canPlayerControl(player.playerId)) return;

        // Track charge start & apply bounded lag-compensated shot power on release so
        // RTT jitter never skews ranked shots while still blocking instant-max-power spoofing.
        const nowMs = Date.now();
        if (safePatch.fireJustPressed || (safePatch.fireHeld && !this.playerChargeStartMs.has(player.playerId))) {
          this.playerChargeStartMs.set(player.playerId, nowMs);
        }
        if (safePatch.cancelCharge) {
          this.playerChargeStartMs.delete(player.playerId);
        }
        if (safePatch.fireJustReleased) {
          const startedAt = this.playerChargeStartMs.get(player.playerId);
          this.playerChargeStartMs.delete(player.playerId);
          const activeWorm = this.engine.getActiveWorm();
          const serverRatio =
            activeWorm && activeWorm.isCharging
              ? activeWorm.chargeRatio
              : startedAt !== undefined
                ? Math.max(0.08, Math.min(1, (nowMs - startedAt) / 1150))
                : 0.5;
          const boundedPower = reconcileLagCompensatedPower(
            (msg.patch as { firePower?: unknown }).firePower,
            serverRatio,
          );
          if (boundedPower !== undefined) {
            safePatch.firePower = boundedPower;
          }
        }

        if (player.playerId === this.lastTurnOwnerPlayerId && isMeaningfulInput(safePatch)) {
          this.turnHadHumanInput = true;
          this.afkTimeouts.delete(player.playerId);
        }
        this.engine.setInput(safePatch);
      }
    });

    this.onMessage<ClientAimMessage>('aim', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (this.phase !== 'playing' || !this.engine) return;
      const player = this.getPlayerByClient(client);
      if (!player) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'aim', { ip, userId: player.playerId })) {
        return;
      }
      if (!this.engine.canPlayerControl(player.playerId)) return;
      const coords = validateWorldCoords(msg.wx, msg.wy, {
        ip,
        userId: player.playerId,
        messageType: 'aim',
      });
      if (coords) {
        if (player.playerId === this.lastTurnOwnerPlayerId) {
          this.turnHadHumanInput = true;
          this.afkTimeouts.delete(player.playerId);
        }
        this.engine.aimTowardWorldPoint(coords.wx, coords.wy);
      }
    });

    this.onMessage<ClientSelectWeaponMessage>('select_weapon', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (this.phase !== 'playing' || !this.engine) return;
      const player = this.getPlayerByClient(client);
      if (!player) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'weapon_action', { ip, userId: player.playerId })) return;
      if (!this.engine.canPlayerControl(player.playerId)) return;
      if (typeof msg.weaponId === 'string' && VALID_WEAPON_IDS.has(msg.weaponId)) {
        if (player.playerId === this.lastTurnOwnerPlayerId) {
          this.turnHadHumanInput = true;
          this.afkTimeouts.delete(player.playerId);
        }
        this.engine.selectWeapon(msg.weaponId as WeaponId, false);
      }
    });

    this.onMessage<ClientSetFuseMessage>('set_fuse', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (this.phase !== 'playing' || !this.engine) return;
      if (!this.allowWindow(`${client.sessionId}:cmd`, 20)) return;
      const player = this.getPlayerByClient(client);
      if (!player || !this.engine.canPlayerControl(player.playerId)) return;
      if (typeof msg.seconds === 'number' && Number.isFinite(msg.seconds)) {
        this.engine.setGrenadeFuse(Math.max(1, Math.min(5, Math.round(msg.seconds))), false);
      }
    });

    this.onMessage('toggle_airstrike_dir', (client) => {
      if (this.phase !== 'playing' || !this.engine) return;
      if (!this.allowWindow(`${client.sessionId}:cmd`, 20)) return;
      const player = this.getPlayerByClient(client);
      if (!player || !this.engine.canPlayerControl(player.playerId)) return;
      this.engine.toggleAirstrikeDirection(false);
    });

    this.onMessage<ClientMapClickMessage>('map_click', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (this.phase !== 'playing' || !this.engine) return;
      const player = this.getPlayerByClient(client);
      if (!player) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'map_click', { ip, userId: player.playerId })) {
        return;
      }
      if (!this.engine.canPlayerControl(player.playerId)) return;
      const coords = validateWorldCoords(msg.wx, msg.wy, {
        ip,
        userId: player.playerId,
        messageType: 'map_click',
      });
      if (coords) {
        const angle = typeof msg.angle === 'number' && Number.isFinite(msg.angle) ? msg.angle : undefined;
        this.engine.handleMapClick(coords.wx, coords.wy, false, angle);
      }
    });

    this.onMessage<{ wx?: number; wy?: number; label?: string; emoteId?: QuickEmoteId }>(
      'map_ping',
      (client, msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (this.phase !== 'playing') return;
        const player = this.getPlayerByClient(client);
        if (!player) return;
        const ip = this.sessionIp.get(client.sessionId);
        if (!this.messageGuard.checkMessage(client, 'map_ping', { ip, userId: player.playerId })) {
          return;
        }
        const coords = validateWorldCoords(msg.wx, msg.wy, {
          ip,
          userId: player.playerId,
          messageType: 'map_ping',
        });
        if (!coords) return;
        const label =
          typeof msg.label === 'string'
            ? sanitizeChatMessage(msg.label).slice(0, 28) || undefined
            : undefined;
        // Strictly validate emoteId against allowlist (never relay unvalidated objects!)
        const safeEmoteId =
          typeof msg.emoteId === 'string' && VALID_EMOTE_IDS.has(msg.emoteId)
            ? (msg.emoteId as QuickEmoteId)
            : undefined;
        this.broadcastTeamPing(player, coords.wx, coords.wy, label, safeEmoteId);
      },
    );
  }

  private reclaimPlayerControl(player: LobbyPlayerInfo): void {
    if (!this.engine || !this.afkTakenOverIds.has(player.playerId)) return;
    this.afkTakenOverIds.delete(player.playerId);
    this.afkTimeouts.delete(player.playerId);
    this.engine.setPlayerBotOverride(player.playerId, false, false);
    this.turnHadHumanInput = true;
    this.pushChat(
      undefined,
      'Sistema',
      -1,
      `✅ ${player.name} ha vuelto y retoma el control de sus worms.`,
      true,
    );
    this.broadcastDeltaSnapshot();
  }

  private broadcastTeamPing(
    player: LobbyPlayerInfo,
    wx: number,
    wy: number,
    label?: string,
    emoteId?: QuickEmoteId,
  ): void {
    const payload: MapPingPayload = {
      id: `ping_${this.pingSeq++}`,
      senderId: player.playerId,
      x: Math.round(wx),
      y: Math.round(wy),
      playerName: player.name,
      teamIndex: player.teamIndex,
      color: player.teamIndex === 0 ? '#EF4444' : '#3B82F6',
      label,
      emoteId,
      timestamp: Date.now(),
    };
    for (const c of this.clients) {
      const target = this.getPlayerByClient(c);
      if (target && target.teamIndex === player.teamIndex) {
        c.send('map_ping', payload);
      }
    }
  }

  override onAuth(
    _client: Client,
    options: MatchRoomJoinOptions = {},
    context?: AuthContext,
  ): {
    playerId: string;
    isAccount: boolean;
    isSpectator: boolean;
    guestToken?: string;
    authenticatedName?: string;
    authenticatedSkin?: PokemonSkinId;
    elo: number;
    ip: string;
  } {
    if (
      typeof options.protocolVersion === 'number' &&
      options.protocolVersion !== PROTOCOL_VERSION
    ) {
      throw new Error(
        `Versión incompatible (cliente v${options.protocolVersion}, servidor v${PROTOCOL_VERSION}). Recarga la página.`,
      );
    }

    const normalizedOpts = {
      authToken:
        typeof options.authToken === 'string' && !options.authToken.startsWith('gst_')
          ? options.authToken
          : undefined,
      guestToken:
        options.guestToken ??
        (typeof options.authToken === 'string' && options.authToken.startsWith('gst_')
          ? options.authToken
          : undefined),
      playerId: options.playerId,
    };

    const resolved = resolveRoomAuth(normalizedOpts, context);
    const playerId = resolved.playerId;
    const wantsSpectate = options.spectate === true && !this.players.has(playerId);

    // Block rejoining after being kicked for spam or kicked by host
    // (for accounts: strictly by playerId; for guests: playerId + short 5-min guest IP cooldown!)
    if (this.messageGuard.isKicked(playerId, resolved.ip, resolved.isAccount)) {
      connectionGuard.releaseConnection(resolved.ip);
      throw new Error('Has sido expulsado de esta sala.');
    }

    if (wantsSpectate) {
      if (this.isRankedMatch) {
        connectionGuard.releaseConnection(resolved.ip);
        throw new Error('No se puede espectar una partida ranked.');
      }
      if (this.roomLocked) {
        connectionGuard.releaseConnection(resolved.ip);
        throw new Error('Esta sala está bloqueada por el anfitrión.');
      }
      if (this.spectators.size >= MAX_SPECTATORS) {
        connectionGuard.releaseConnection(resolved.ip);
        throw new Error('Límite de espectadores alcanzado en esta sala.');
      }
      return {
        playerId,
        isAccount: resolved.isAccount,
        isSpectator: true,
        guestToken: resolved.guestToken,
        authenticatedName: resolved.authenticatedName,
        authenticatedSkin: resolved.authenticatedSkin,
        elo: 1000,
        ip: resolved.ip,
      };
    }

    // Enforce explicit player capacity separately from spectator capacity so spectators NEVER steal player slots!
    const playerCapacity = maxPerTeamFor(this.settings.mode) * 2;
    if (!this.players.has(playerId) && this.players.size >= playerCapacity) {
      connectionGuard.releaseConnection(resolved.ip);
      throw new Error('La sala está llena.');
    }

    const recentLobbyExp = this.recentlyLeftLobby.get(playerId);
    const wasRecentLobbyMember = Boolean(recentLobbyExp && recentLobbyExp > Date.now());
    if (this.roomLocked && !this.players.has(playerId) && !wasRecentLobbyMember) {
      connectionGuard.releaseConnection(resolved.ip);
      throw new Error('Esta sala está bloqueada por el anfitrión.');
    }

    // Limit simultaneous rooms created per account/player (only for non-matchmaker rooms on first join)
    if (!this.isMatchedRoom && this.players.size === 0 && !this.creatorKey) {
      if (!connectionGuard.canCreateRoom(playerId)) {
        connectionGuard.releaseConnection(resolved.ip);
        throw new Error('Ya tienes demasiadas salas abiertas simultáneamente.');
      }
    }

    // Matched rooms only admit players assigned by the Matchmaker!
    if (
      this.isMatchedRoom &&
      this.expectedAssignments.size > 0 &&
      !this.expectedAssignments.has(playerId)
    ) {
      connectionGuard.releaseConnection(resolved.ip);
      throw new Error(
        'Esta sala es una partida emparejada privada para los jugadores asignados.',
      );
    }

    // During playing/countdown: allow existing players OR late-arriving expected matched players!
    if (this.phase === 'playing' || this.phase === 'countdown') {
      const isExisting = this.players.has(playerId);
      const isExpectedLate = this.expectedAssignments.has(playerId);
      if (!playerId || (!isExisting && !isExpectedLate)) {
        connectionGuard.releaseConnection(resolved.ip);
        throw new Error('La partida ya ha comenzado.');
      }
    }

    const elo = accountStore.getPlayerElo(playerId, this.settings.mode);
    return {
      playerId,
      isAccount: resolved.isAccount,
      isSpectator: false,
      guestToken: resolved.guestToken,
      authenticatedName: resolved.authenticatedName,
      authenticatedSkin: resolved.authenticatedSkin,
      elo,
      ip: resolved.ip,
    };
  }

  override onJoin(
    client: Client,
    options: MatchRoomJoinOptions = {},
    auth?: {
      playerId: string;
      isAccount: boolean;
      isSpectator?: boolean;
      guestToken?: string;
      authenticatedName?: string;
      authenticatedSkin?: PokemonSkinId;
      elo: number;
      ip: string;
    },
  ): void {
    const playerId = auth?.playerId || `guest_${client.sessionId}`;
    const elo = auth?.elo ?? 1000;
    if (auth?.ip) this.sessionIp.set(client.sessionId, auth.ip);
    if (auth?.guestToken) this.sessionGuestToken.set(client.sessionId, auth.guestToken);

    if (auth?.isSpectator) {
      const specName = sanitizePlayerName(auth.authenticatedName ?? options.name, 'Espectador');
      this.spectators.set(client.sessionId, { playerId, name: specName });
      // Do NOT send pre-join chat history or team surrender votes to spectators
      client.send('lobby_state', this.getLobbySnapshot(false, undefined, true));
      if (this.phase === 'playing' && this.engine) {
        const initPayload = this.buildMatchInitPayload(false);
        if (initPayload) {
          client.send('match_init', initPayload);
          this.initialMatchInitSent.add(client.sessionId);
        }
      }
      this.broadcastLobbyState(client);
      return;
    }
    if (!this.isMatchedRoom && !this.creatorKey) {
      this.creatorKey = playerId;
      this.originalHostPlayerId = playerId;
      connectionGuard.registerRoomCreator(this.creatorKey, this.roomId);
    }
    this.recentlyLeftLobby.delete(playerId);
    this.disconnectedAtByPlayerId.delete(playerId);
    this.afkTimeouts.delete(playerId);

    if (this.emptyMatchDisposeTimer) {
      clearTimeout(this.emptyMatchDisposeTimer);
      this.emptyMatchDisposeTimer = null;
    }

    // Seamless reconnection OR duplicate-tab replacement for an existing player!
    const existing = this.players.get(playerId);
    if (existing) {
      if (existing.sessionId && existing.sessionId !== client.sessionId) {
        const oldClient = this.clients.find((c) => c.sessionId === existing.sessionId);
        if (oldClient) {
          oldClient.send('session_replaced', {
            message: 'Tu cuenta ha retomado esta sala desde otra pestaña o dispositivo.',
          });
          oldClient.leave(4001);
        }
        this.sessionToPlayerId.delete(existing.sessionId);
      }

      existing.sessionId = client.sessionId;
      existing.connected = true;
      existing.elo = elo;
      existing.tier = getRankTierForElo(elo);
      this.sessionToPlayerId.set(client.sessionId, playerId);
      if (existing.isHost || !this.hostSessionId) {
        this.hostSessionId = client.sessionId;
        existing.isHost = true;
      }
      if (this.engine && this.phase === 'playing') {
        this.engine.setPlayerBotOverride(playerId, false, false);
        this.broadcastDeltaSnapshot();
        presenceRegistry.setActiveMatchAiCovering(playerId, false);
        presenceRegistry.setStatus(
          playerId,
          'in_match',
          `Jugando ${this.settings.mode.toUpperCase()}`,
          undefined,
          this.roomId,
        );
      } else {
        presenceRegistry.setStatus(
          playerId,
          'in_lobby',
          `En sala ${this.settings.mode.toUpperCase()}`,
          !this.isMatchedRoom
            ? {
                kind: 'room',
                code: this.settings.roomCode,
                isPrivate: this.settings.privacy === 'private',
              }
            : undefined,
          this.roomId,
        );
      }
      this.pushThrottledJoinLeaveChat(playerId, `✅ ${existing.name} se ha reconectado y retoma el control.`, client);
      this.syncRegistry();
      this.broadcastLobbyState(client);
      return;
    }

    const assignment = this.expectedAssignments.get(playerId);

    // Late-arriving matched player joining after the 8s bot grace timer started!
    if (this.phase === 'playing') {
      if (!assignment || !this.engine) {
        throw new Error('La partida ya ha comenzado.');
      }
      const rawLateName = sanitizePlayerName(
        auth?.authenticatedName ?? options.name ?? assignment.name,
        'Entrenador',
      );
      const safeLateName =
        !auth?.isAccount && isReservedDisplayName(rawLateName)
          ? `Entrenador ${this.players.size + 1}`
          : rawLateName;
      const info: LobbyPlayerInfo = {
        sessionId: client.sessionId,
        playerId,
        name: safeLateName,
        skinId: sanitizeSkinId(options.skinId ?? auth?.authenticatedSkin ?? assignment.skinId),
        teamIndex: assignment.teamIndex,
        ready: true,
        isHost: false,
        connected: true,
        partyCode: assignment.partyCode,
        elo,
        tier: getRankTierForElo(elo),
        pingMs: 0,
        isAccount: Boolean(auth?.isAccount),
      };
      this.players.set(playerId, info);
      this.sessionToPlayerId.set(client.sessionId, playerId);
      this.participatingPlayerIds.add(playerId);

      // Hand over an unassigned bot worm on their assigned team AND mark team as human!
      const teamId = assignment.teamIndex === 0 ? 'team_1' : 'team_2';
      const engineTeam = this.engine.teams.find((t) => t.id === teamId);
      if (engineTeam) {
        engineTeam.controller = 'human';
      }
      const botWorms = this.engine.worms.filter(
        (w) => w.teamId === teamId && w.botControlled && !w.ownerPlayerId,
      );
      if (this.settings.mode === '1v1') {
        for (let i = 0; i < botWorms.length; i++) {
          const bw = botWorms[i];
          bw.ownerPlayerId = playerId;
          bw.ownerName = info.name;
          if (i === 0) bw.name = info.name;
          bw.botControlled = false;
          bw.disconnected = false;
        }
      } else if (botWorms[0]) {
        botWorms[0].ownerPlayerId = playerId;
        botWorms[0].ownerName = info.name;
        botWorms[0].name = info.name;
        botWorms[0].botControlled = false;
        botWorms[0].disconnected = false;
      }

      presenceRegistry.setActiveMatch(playerId, {
        roomId: this.roomId,
        roomCode: this.settings.roomCode,
        mode: this.settings.mode,
        teamIndex: info.teamIndex,
        aiCovering: false,
      });
      this.pushChat(
        undefined,
        'Sistema',
        -1,
        `🚀 ${info.name} llegó a tiempo y releva a la CPU.`,
        true,
        client,
      );
      this.syncRegistry();
      this.broadcastLobbyState(client);
      // Do NOT send duplicate match_init here — client requests it once via request_state!
      return;
    }

    const maxPerTeam = maxPerTeamFor(this.settings.mode);
    let teamIndex: OnlineTeamSide;

    if (assignment) {
      teamIndex = assignment.teamIndex;
    } else if (
      (options.teamIndex === 0 || options.teamIndex === 1) &&
      this.getTeamPlayers(options.teamIndex).length < maxPerTeam
    ) {
      teamIndex = options.teamIndex;
    } else {
      const count0 = this.getTeamPlayers(0).length;
      const count1 = this.getTeamPlayers(1).length;
      teamIndex = count0 <= count1 ? 0 : 1;
    }

    const isHost = this.players.size === 0;
    if (isHost) {
      this.hostSessionId = client.sessionId;
    }

    const rawJoinName = sanitizePlayerName(
      auth?.authenticatedName ?? options.name ?? assignment?.name,
      `Jugador ${this.players.size + 1}`,
    );
    const safeJoinName =
      !auth?.isAccount && isReservedDisplayName(rawJoinName)
        ? `Jugador ${this.players.size + 1}`
        : rawJoinName;

    const info: LobbyPlayerInfo = {
      sessionId: client.sessionId,
      playerId,
      name: safeJoinName,
      skinId: sanitizeSkinId(options.skinId ?? auth?.authenticatedSkin ?? assignment?.skinId),
      teamIndex,
      ready: this.autoStartRoom,
      isHost,
      connected: true,
      partyCode: options.partyCode ?? assignment?.partyCode,
      elo,
      tier: getRankTierForElo(elo),
      pingMs: 0,
      isAccount: Boolean(auth?.isAccount),
    };

    this.players.set(playerId, info);
    this.sessionToPlayerId.set(client.sessionId, playerId);
    presenceRegistry.setStatus(
      playerId,
      'in_lobby',
      `En sala ${this.settings.mode.toUpperCase()}`,
      !this.isMatchedRoom
        ? {
            kind: 'room',
            code: this.settings.roomCode,
            isPrivate: this.settings.privacy === 'private',
          }
        : undefined,
      this.roomId,
    );

    this.pushChat(undefined, 'Sistema', -1, `${info.name} entró a la sala.`, true, client);
    this.syncRegistry();
    this.broadcastLobbyState(client);

    // Auto-start when all expected matched players have arrived!
    if (
      this.autoStartRoom &&
      this.phase === 'lobby' &&
      this.expectedAssignments.size > 0 &&
      Array.from(this.expectedAssignments.keys()).every((pid) => this.players.has(pid))
    ) {
      if (this.autoStartGraceTimer) {
        clearTimeout(this.autoStartGraceTimer);
        this.autoStartGraceTimer = null;
      }
      this.beginCountdown(this.defaultCountdownSeconds);
    }
  }

  override onLeave(client: Client, code?: number): void {
    const ip = this.sessionIp.get(client.sessionId);
    if (ip) {
      connectionGuard.releaseConnection(ip);
      this.sessionIp.delete(client.sessionId);
    }
    this.sessionGuestToken.delete(client.sessionId);
    this.messageGuard.cleanupSession(client.sessionId);
    // Per-session rate-limit keys are `${sessionId}:...`: drop them so long-lived lobbies don't grow forever.
    const sessionPrefix = `${client.sessionId}:`;
    for (const key of this.rateTimestamps.keys()) {
      if (key.startsWith(sessionPrefix)) this.rateTimestamps.delete(key);
    }
    for (const key of this.rateWindows.keys()) {
      if (key.startsWith(sessionPrefix)) this.rateWindows.delete(key);
    }

    if (this.spectators.delete(client.sessionId)) {
      this.broadcastLobbyState();
      return;
    }

    const playerId = this.sessionToPlayerId.get(client.sessionId);
    if (!playerId) return;
    const player = this.players.get(playerId);
    if (!player) return;

    // If this was an old replaced tab, do NOT mark the new active session as disconnected!
    if (player.sessionId !== client.sessionId) {
      this.sessionToPlayerId.delete(client.sessionId);
      return;
    }

    const consented = code === CloseCode.CONSENTED;
    this.sessionToPlayerId.delete(client.sessionId);

    if (this.phase === 'playing') {
      player.connected = false;
      this.disconnectedAtByPlayerId.set(playerId, Date.now());
      this.engine?.setPlayerBotOverride(playerId, true, true);

      if (consented) {
        presenceRegistry.clearActiveMatch(playerId, this.roomId);
        presenceRegistry.setStatus(playerId, 'online');

        // Leaving a live ranked match on purpose always counts as an abandon, from the first second
        // (same anti-dodge rule as the matched countdown and early surrenders: no free exits).
        if (
          this.isRankedMatch &&
          !this.matchHadBots &&
          this.participatingPlayerIds.has(playerId) &&
          !this.abandonedPlayerIds.has(playerId)
        ) {
          this.abandonedPlayerIds.add(playerId);
          accountStore.applyAbandonPenalty(playerId, this.settings.mode);
        }

        this.pushThrottledJoinLeaveChat(
          playerId,
          `🤖 ${player.name} abandonó el combate (la CPU cubre sus turnos).`,
        );
      } else {
        presenceRegistry.setActiveMatchAiCovering(playerId, true);
        this.pushThrottledJoinLeaveChat(
          playerId,
          `⚡ ${player.name} se desconectó — la CPU cubre sus turnos hasta que reconecte.`,
        );
      }

      let anyConnected = false;
      for (const p of this.players.values()) {
        if (p.connected) {
          anyConnected = true;
          break;
        }
      }
      if (!anyConnected && !this.emptyMatchDisposeTimer) {
        this.emptyMatchDisposeTimer = setTimeout(() => {
          this.emptyMatchDisposeTimer = null;
          try {
            let stillAny = false;
            for (const p of this.players.values()) {
              if (p.connected) {
                stillAny = true;
                break;
              }
            }
            if (!stillAny) {
              // If everyone disconnected in a live Ranked match, apply abandon penalties before disposing!
              if (this.phase === 'playing' && this.isRankedMatch && !this.matchHadBots) {
                for (const pid of this.participatingPlayerIds) {
                  if (!this.abandonedPlayerIds.has(pid)) {
                    this.abandonedPlayerIds.add(pid);
                    accountStore.applyAbandonPenalty(pid, this.settings.mode);
                  }
                }
              }
              void this.disconnect();
            }
          } catch (err) {
            console.error(`[PokeMatchRoom ${this.roomId}] emptyMatchDisposeTimer error:`, err);
          }
        }, 60_000);
      }
    } else {
      const wasCountdown = this.phase === 'countdown';
      this.players.delete(playerId);
      this.rematchVotes.delete(playerId);
      this.stayAsTeamVotes.delete(playerId);
      presenceRegistry.clearActiveMatch(playerId, this.roomId);
      presenceRegistry.setStatus(playerId, 'online');
      // Keep a 45s grace entry for unconsented lobby drops so friends can rejoin a locked lobby!
      if (!consented && this.phase === 'lobby') {
        this.recentlyLeftLobby.set(playerId, Date.now() + 45_000);
      }
      this.pushThrottledJoinLeaveChat(playerId, `${player.name} salió de la sala.`);
      if (wasCountdown) {
        // Penalize dodging a matched Ranked countdown (both leave button AND closing tab!)
        if (this.isRankedMatch && this.isMatchedRoom) {
          accountStore.applyAbandonPenalty(playerId, this.settings.mode);
        }
        this.cancelCountdown();
        // CRITICAL FIX: Never leave a matched room stranded in lobby forever when someone drops during countdown!
        if (this.isMatchedRoom && this.players.size > 0) {
          this.scheduleMatchedGraceStart(5_000);
        }
      }
    }

    if (client.sessionId === this.hostSessionId) {
      this.reassignHost();
    }

    this.syncRegistry();
    this.broadcastLobbyState();
  }

  override onDispose(): void {
    this.cancelCountdown();
    if (this.autoStartGraceTimer) {
      clearTimeout(this.autoStartGraceTimer);
      this.autoStartGraceTimer = null;
    }
    if (this.emptyMatchDisposeTimer) {
      clearTimeout(this.emptyMatchDisposeTimer);
      this.emptyMatchDisposeTimer = null;
    }
    if (this.finishedEngineCleanupTimer) {
      clearTimeout(this.finishedEngineCleanupTimer);
      this.finishedEngineCleanupTimer = null;
    }
    this.clearSurrenderTimers();
    presenceRegistry.revokeInvitesForCode(this.settings?.roomCode ?? '');
    presenceRegistry.clearActiveMatchesForRoom(this.roomId);
    const code = this.settings?.roomCode ?? '';
    for (const p of this.players.values()) {
      presenceRegistry.setOnlineIfRoomMatches(p.playerId, code, this.roomId);
    }
    this.messageGuard.dispose();
    this.serverPingProbe.clear();
    this.initialMatchInitSent.clear();
    roomRegistry.releaseMatchRoom(this.roomId);
    connectionGuard.releaseRoomCreator(this.creatorKey, this.roomId);
  }

  // ==================== LOBBY HELPERS ====================

  private getPlayerByClient(client: Client): LobbyPlayerInfo | undefined {
    const pid = this.sessionToPlayerId.get(client.sessionId);
    return pid ? this.players.get(pid) : undefined;
  }

  private getTeamPlayers(teamIndex: OnlineTeamSide): LobbyPlayerInfo[] {
    return Array.from(this.players.values()).filter((p) => p.teamIndex === teamIndex);
  }

  private pruneDisconnectedPlayers(): void {
    for (const [pid, p] of this.players.entries()) {
      if (!p.connected) {
        this.players.delete(pid);
        this.rematchVotes.delete(pid);
        this.stayAsTeamVotes.delete(pid);
        presenceRegistry.clearActiveMatch(pid, this.roomId);
        presenceRegistry.setStatus(pid, 'online');
      }
    }
  }

  private reassignHost(): void {
    for (const p of this.players.values()) p.isHost = false;
    const nextHost = Array.from(this.players.values()).find((p) => p.connected);
    if (nextHost) {
      nextHost.isHost = true;
      this.hostSessionId = nextHost.sessionId;
    } else {
      this.hostSessionId = '';
    }
  }

  private rebalanceTeamsForMode(): void {
    const cap = maxPerTeamFor(this.settings.mode);
    const list = Array.from(this.players.values());
    let c0 = 0;
    let c1 = 0;
    for (const p of list) {
      if (p.teamIndex === 0 && c0 < cap) {
        c0++;
      } else if (p.teamIndex === 1 && c1 < cap) {
        c1++;
      } else if (c0 < cap) {
        p.teamIndex = 0;
        c0++;
      } else {
        p.teamIndex = 1;
        c1++;
      }
    }
  }

  private validateCanStart(): string | null {
    const connected = Array.from(this.players.values()).filter((p) => p.connected);
    if (connected.length === 0) return 'No hay jugadores conectados.';

    if (!this.settings.fillWithBots) {
      const team0 = connected.filter((p) => p.teamIndex === 0);
      const team1 = connected.filter((p) => p.teamIndex === 1);
      if (team0.length === 0 || team1.length === 0) {
        return 'Necesitas al menos 1 jugador en cada equipo (o activa "Rellenar con Bots").';
      }
    }
    return null;
  }

  private clearSurrenderTimers(): void {
    if (this.surrenderTimers[0]) {
      clearTimeout(this.surrenderTimers[0]);
      this.surrenderTimers[0] = null;
    }
    if (this.surrenderTimers[1]) {
      clearTimeout(this.surrenderTimers[1]);
      this.surrenderTimers[1] = null;
    }
    this.surrenderVotes[0] = null;
    this.surrenderVotes[1] = null;
  }

  private pushThrottledJoinLeaveChat(playerId: string, text: string, except?: Client): void {
    const now = Date.now();
    const last = this.lastJoinLeaveChatAt.get(playerId) ?? 0;
    if (now - last < 8_000) return;
    this.lastJoinLeaveChatAt.set(playerId, now);
    this.pushChat(undefined, 'Sistema', -1, text, true, except);
  }

  private beginCountdown(seconds: number): void {
    if (roomRegistry.isDraining()) {
      this.broadcast('room_error', {
        message: 'El servidor se está reiniciando: espera un momento y vuelve a intentarlo.',
      });
      return;
    }
    this.cancelCountdown();
    this.phase = 'countdown';
    this.countdownSeconds = seconds;
    this.rematchVotes.clear();
    this.stayAsTeamVotes.clear();
    this.stayPartyInfoByTeam[0] = null;
    this.stayPartyInfoByTeam[1] = null;
    this.stayPartyCreatingByTeam[0] = false;
    this.stayPartyCreatingByTeam[1] = false;
    this.syncRegistry();
    this.broadcastLobbyState();

    this.countdownTimer = setInterval(() => {
      try {
        this.countdownSeconds -= 1;
        if (this.countdownSeconds <= 0) {
          this.cancelCountdown();
          this.launchAuthoritativeMatch();
        } else {
          this.broadcastLobbyState();
        }
      } catch (err) {
        console.error(`[PokeMatchRoom ${this.roomId}] countdownTimer error:`, err);
        this.cancelCountdown();
      }
    }, 1000);
  }

  private cancelCountdown(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.phase === 'countdown') {
      this.phase = 'lobby';
      this.countdownSeconds = 0;
      this.syncRegistry();
    }
  }

  private resetToLobby(): void {
    this.autoDispose = true;
    this.engine = null;
    this.carveHistory = [];
    this.carveHistoryStartVersion = 0;
    this.pendingCarves = [];
    this.pendingEvents = [];
    this.lastRankingDeltas = [];
    this.surrenderVotes[0] = null;
    this.surrenderVotes[1] = null;
    this.afkTakenOverIds.clear();
    this.initialMatchInitSent.clear();
    this.phase = 'lobby';
    this.rematchVotes.clear();
    this.stayAsTeamVotes.clear();
    this.stayPartyCreatingByTeam[0] = false;
    this.stayPartyCreatingByTeam[1] = false;
    this.stayPartyInfoByTeam[0] = null;
    this.stayPartyInfoByTeam[1] = null;
    this.settings.mapSeed = randomSeed();
    presenceRegistry.clearActiveMatchesForRoom(this.roomId);

    // Fix ghost players: drop anyone who disconnected during the match!
    this.pruneDisconnectedPlayers();

    for (const p of this.players.values()) {
      p.ready = false;
      presenceRegistry.setStatus(
        p.playerId,
        'in_lobby',
        `En sala ${this.settings.mode.toUpperCase()}`,
        !this.isMatchedRoom
          ? {
              kind: 'room',
              code: this.settings.roomCode,
              isPrivate: this.settings.privacy === 'private',
            }
          : undefined,
        this.roomId,
      );
    }
    if (!this.hostSessionId) this.reassignHost();
    this.syncRegistry();
    this.broadcastLobbyState();
  }

  // ==================== AUTHORITATIVE MATCH LIFECYCLE ====================

  private buildMatchConfig(): MatchConfig {
    // Prune ghost players from previous matches before launching a rematch!
    this.pruneDisconnectedPlayers();
    const activeBracketMatch = this.tournament.isActive() ? this.tournament.getCurrentMatch() : null;
    const team0Players = activeBracketMatch?.playerAId
      ? Array.from(this.players.values()).filter((p) => p.connected && p.playerId === activeBracketMatch.playerAId)
      : this.getTeamPlayers(0).filter((p) => p.connected);
    const team1Players = activeBracketMatch?.playerBId
      ? Array.from(this.players.values()).filter((p) => p.connected && p.playerId === activeBracketMatch.playerBId)
      : this.getTeamPlayers(1).filter((p) => p.connected);
    this.matchHadBots = false;

    const buildTeam = (
      id: string,
      name: string,
      color: string,
      humans: LobbyPlayerInfo[],
      seedOffset: number,
    ): TeamConfig => {
      const members: TeamConfigMember[] = [];

      if (this.settings.mode === '1v1') {
        const wormsPerTeam = 3;
        if (humans.length > 0) {
          const owner = humans[0];
          const primarySkinIdx = POKEMON_SKINS.findIndex((s) => s.id === owner.skinId);
          for (let i = 0; i < wormsPerTeam; i++) {
            const skin =
              i === 0
                ? POKEMON_SKINS[Math.max(0, primarySkinIdx)]
                : POKEMON_SKINS[(Math.max(0, primarySkinIdx) + i * 3 + seedOffset) % POKEMON_SKINS.length];
            members.push({
              name: i === 0 ? owner.name : skin.name,
              skinId: skin.id,
              heldItem: owner.heldItem ?? 'none',
              ownerPlayerId: owner.playerId,
              ownerName: owner.name,
              botControlled: false,
            });
          }
          return { id, name, color, controller: 'human', members };
        } else {
          this.matchHadBots = true;
          for (let i = 0; i < wormsPerTeam; i++) {
            const skin = POKEMON_SKINS[(i * 2 + seedOffset) % POKEMON_SKINS.length];
            members.push({
              name: `[CPU] ${skin.name}`,
              skinId: skin.id,
              botControlled: true,
            });
          }
          return { id, name: `${name} (CPU)`, color, controller: 'ai_trainer', members };
        }
      }

      const usedSkins = new Set<PokemonSkinId>();
      for (const p of humans) {
        usedSkins.add(p.skinId);
        members.push({
          name: p.name,
          skinId: p.skinId,
          heldItem: p.heldItem ?? 'none',
          ownerPlayerId: p.playerId,
          ownerName: p.name,
          botControlled: false,
        });
      }

      const targetWorms = this.settings.fillWithBots ? 4 : Math.max(1, humans.length);
      let skinCursor = seedOffset;
      while (members.length < targetWorms) {
        this.matchHadBots = true;
        const skin = POKEMON_SKINS[skinCursor % POKEMON_SKINS.length];
        skinCursor++;
        if (usedSkins.has(skin.id) && skinCursor < POKEMON_SKINS.length * 2) continue;
        usedSkins.add(skin.id);
        members.push({
          name: `[CPU] ${skin.name}`,
          skinId: skin.id,
          botControlled: true,
        });
      }

      return {
        id,
        name,
        color,
        controller: humans.length > 0 ? 'human' : 'ai_trainer',
        members,
      };
    };

    const seed = this.settings.mapSeed ?? randomSeed();
    const team0Name =
      this.settings.mode === '1v1' && team0Players[0]
        ? `Equipo ${team0Players[0].name}`
        : 'Equipo Rojo';
    const team1Name =
      this.settings.mode === '1v1' && team1Players[0]
        ? `Equipo ${team1Players[0].name}`
        : 'Equipo Azul';

    return {
      teams: [
        buildTeam('team_1', team0Name, '#EF4444', team0Players, 0),
        buildTeam('team_2', team1Name, '#3B82F6', team1Players, 5),
      ],
      biome: this.settings.biome,
      topography: this.settings.topography,
      seed,
      turnTime: this.settings.turnTime,
      suddenDeathTurn: this.settings.suddenDeathTurn,
      crateFrequency: this.settings.crateFrequency,
      scheme: this.settings.scheme,
      normalizeStats: this.isRankedMatch,
      disableRng: this.isRankedMatch && this.settings.scheme === 'competitive',
      chessClockEnabled: Boolean(this.settings.chessClockEnabled),
      chessClockSeconds: this.settings.chessClockSeconds ?? 180,
      chessClockIncrement: this.settings.chessClockIncrement ?? 8,
      legendaryEventEnabled: this.settings.legendaryEventEnabled !== false,
    };
  }

  private pushCarveOp(op: TerrainCarveOp): void {
    this.carveHistory.push(op);
    if (this.carveHistory.length > MAX_CARVE_HISTORY) {
      const overflow = this.carveHistory.length - MAX_CARVE_HISTORY;
      this.carveHistory.splice(0, overflow);
      this.carveHistoryStartVersion += overflow;
    }
  }

  private launchAuthoritativeMatch(): void {
    if (roomRegistry.isDraining()) {
      this.phase = 'lobby';
      this.broadcast('room_error', {
        message: 'El servidor se está reiniciando: espera un momento y vuelve a intentarlo.',
      });
      this.broadcastLobbyState();
      return;
    }
    if (this.finishedEngineCleanupTimer) {
      clearTimeout(this.finishedEngineCleanupTimer);
      this.finishedEngineCleanupTimer = null;
    }
    this.clearSurrenderTimers();
    this.endedBySurrender = false;
    this.surrenderedTeamIndex = null;
    this.matchExceptionCount = 0;
    this.cpuCoveredPlayerIds.clear();
    presenceRegistry.revokeInvitesForCode(this.settings.roomCode);
    // Resolve absent tournament players cleanly (with 15s reconnect grace window + clear announcements!)
    if (this.tournament.isActive()) {
      const nowMs = Date.now();
      let cur = this.tournament.getCurrentMatch();
      while (cur && this.tournament.isActive()) {
        const pA = cur.playerAId ? this.players.get(cur.playerAId) : undefined;
        const pB = cur.playerBId ? this.players.get(cur.playerBId) : undefined;
        const aOk = Boolean(pA && pA.connected);
        const bOk = Boolean(pB && pB.connected);
        if (aOk && bOk) break;

        // Reconnect grace window: if a duelist dropped < 15s ago, pause launch instead of instant forfeit!
        const aRecentDrop = !aOk && cur.playerAId && nowMs - (this.disconnectedAtByPlayerId.get(cur.playerAId) ?? 0) < 15_000;
        const bRecentDrop = !bOk && cur.playerBId && nowMs - (this.disconnectedAtByPlayerId.get(cur.playerBId) ?? 0) < 15_000;
        if (aRecentDrop || bRecentDrop) {
          const missingName = aRecentDrop ? (cur.playerAName ?? 'Jugador A') : (cur.playerBName ?? 'Jugador B');
          this.pushChat(
            undefined,
            'Sistema',
            -1,
            `⏳ Esperando reconexión de ${missingName} (15s de margen antes de incomparecencia)...`,
            true,
          );
          this.phase = 'lobby';
          this.broadcastLobbyState();
          return;
        }

        if (aOk && !bOk && cur.playerAId) {
          this.pushChat(undefined, 'Sistema', -1, `🏆 ${cur.playerBName ?? 'Rival'} está ausente — ${cur.playerAName} avanza por incomparecencia.`, true);
          this.tournament.recordWinner(cur.playerAId);
        } else if (!aOk && bOk && cur.playerBId) {
          this.pushChat(undefined, 'Sistema', -1, `🏆 ${cur.playerAName ?? 'Rival'} está ausente — ${cur.playerBName} avanza por incomparecencia.`, true);
          this.tournament.recordWinner(cur.playerBId);
        } else {
          this.pushChat(
            undefined,
            'Sistema',
            -1,
            `🏆 Ambos jugadores del cruce (${cur.playerAName ?? '?'} vs ${cur.playerBName ?? '?'}) están ausentes — el torneo se cancela.`,
            true,
          );
          this.tournament.reset();
          break;
        }
        cur = this.tournament.getCurrentMatch();
      }
      if (!this.tournament.isActive()) {
        const snap = this.tournament.getSnapshot();
        if (snap?.championName) {
          this.pushChat(undefined, 'Sistema', -1, `🏆 ¡${snap.championName} gana el torneo!`, true);
        }
        const prev = this.tournament.getPreviousRoomSettings();
        if (prev) {
          this.settings.mode = prev.mode;
          this.settings.fillWithBots = prev.fillWithBots;
          this.maxClients = maxPerTeamFor(prev.mode) * 2 + MAX_SPECTATORS;
        }
        this.broadcastLobbyState();
        return;
      }
    }

    const config = this.buildMatchConfig();
    this.carveHistory = [];
    this.carveHistoryStartVersion = 0;
    this.cachedTerrainRleVersion = -1;
    this.cachedTerrainRle = null;
    this.pendingCarves = [];
    this.pendingEvents = [];
    this.lastRankingDeltas = [];
    this.simTick = 0;
    this.simAccumulator = 0;
    this.phase = 'playing';
    this.autoDispose = false;
    this.afkTimeouts.clear();
    this.afkTakenOverIds.clear();
    this.disconnectedAtByPlayerId.clear();
    this.initialMatchInitSent.clear();
    this.turnHadHumanInput = false;
    this.lastTrackedTurnNumber = -1;
    this.lastTurnOwnerPlayerId = undefined;

    this.participatingPlayerIds.clear();
    const activeDuel = this.tournament.isActive() ? this.tournament.getCurrentMatch() : null;
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      if (activeDuel && p.playerId !== activeDuel.playerAId && p.playerId !== activeDuel.playerBId) continue;
      this.participatingPlayerIds.add(p.playerId);
    }

    // Any match that started with bots is strictly Casual (never changes ELO!)
    if (this.matchHadBots) {
      this.isRankedMatch = false;
    }

    this.engine = new GameEngine(config, {
      onEvent: (ev) => {
        // Footsteps fire every 0.18 s while walking: forward at most ~3/s to every client (pure cosmetics)
        if (ev.type === 'footstep') {
          const nowMs = Date.now();
          if (nowMs - this.lastFootstepBroadcastAt < 340) return;
          this.lastFootstepBroadcastAt = nowMs;
        }
        this.pendingEvents.push(ev);
      },
      onTerrainCarved: (cx, cy, radius, isFire) => {
        const op: TerrainCarveOp = {
          kind: 'circle',
          cx: Math.round(cx),
          cy: Math.round(cy),
          radius: Math.round(radius),
          ...(isFire ? { isFire: true } : {}),
        };
        this.pushCarveOp(op);
        this.pendingCarves.push(op);
      },
      onTerrainBeamCarved: (x0, y0, x1, y1, radius, isFire) => {
        const op: TerrainCarveOp = {
          kind: 'beam',
          x0: Math.round(x0),
          y0: Math.round(y0),
          x1: Math.round(x1),
          y1: Math.round(y1),
          radius: Math.round(radius),
          ...(isFire ? { isFire: true } : {}),
        };
        this.pushCarveOp(op);
        this.pendingCarves.push(op);
      },
      onTerrainChunkWelded: (op) => {
        this.pushCarveOp(op);
        this.pendingCarves.push(op);
      },
    });

    for (const p of this.players.values()) {
      if (!this.participatingPlayerIds.has(p.playerId)) continue;
      presenceRegistry.setActiveMatch(p.playerId, {
        roomId: this.roomId,
        roomCode: this.settings.roomCode,
        mode: this.settings.mode,
        teamIndex: p.teamIndex,
        aiCovering: !p.connected,
      });
    }

    this.lastBroadcastPhase = this.engine.turnMachine.phase;
    this.matchStartedAt = Date.now();
    this.abandonedPlayerIds.clear();
    this.syncRegistry();
    this.broadcastLobbyState();

    // Pre-build ONE shared MatchInitPayload instead of serializing per-client!
    const sharedPayload = this.buildMatchInitPayload(true);
    if (sharedPayload) {
      this.broadcast('match_init', sharedPayload);
      for (const c of this.clients) {
        this.initialMatchInitSent.add(c.sessionId);
      }
    }
  }

  private buildMatchInitPayload(
    updateBaseline: boolean = false,
    knownTerrainVersion?: number,
  ): MatchInitPayload | null {
    if (!this.engine) return null;
    const tv = this.engine.terrainVersion;
    let carves: TerrainCarveOp[];
    let fromTv: number | undefined;
    let terrainRle: number[] | undefined;

    if (
      knownTerrainVersion !== undefined &&
      knownTerrainVersion >= this.carveHistoryStartVersion &&
      knownTerrainVersion <= tv &&
      tv - knownTerrainVersion <= 200
    ) {
      const sliceStart = knownTerrainVersion - this.carveHistoryStartVersion;
      carves = sliceStart < this.carveHistory.length ? this.carveHistory.slice(sliceStart) : [];
      fromTv = knownTerrainVersion;
    } else if (this.carveHistoryStartVersion > 0 || this.carveHistory.length > 300) {
      // Lossless RLE terrain snapshot when history was truncated or long (>300 ops) so reconnecting
      // players ALWAYS recover 100% exact terrain with zero lost craters!
      carves = [];
      fromTv = tv;
      if (this.cachedTerrainRleVersion !== tv || !this.cachedTerrainRle) {
        this.cachedTerrainRle = encodeMaskRle(this.engine.terrain.data);
        this.cachedTerrainRleVersion = tv;
      }
      terrainRle = this.cachedTerrainRle;
    } else {
      carves = this.carveHistory;
      fromTv = 0;
    }

    return {
      config: this.engine.config,
      carveHistory: carves,
      fromTerrainVersion: fromTv,
      terrainVersion: tv,
      ...(terrainRle ? { terrainRle } : {}),
      isRankedMatch: this.isRankedMatch,
      snapshot: this.engine.getNetworkSnapshot(this.simTick, updateBaseline),
      hud: this.engine.getHudSnapshot(),
    };
  }

  private sendMatchInitToClient(client: Client, knownTerrainVersion?: number): void {
    const payload = this.buildMatchInitPayload(false, knownTerrainVersion);
    if (payload) {
      client.send('match_init', payload);
      this.initialMatchInitSent.add(client.sessionId);
    }
  }

  /**
   * Wall-clock driven fixed-step accumulator: timer jitter or a short event-loop stall no longer slows
   * (or speeds up) match time. Catch-up is capped at 4 steps per frame so a long stall can't spiral.
   */
  private onSimulationFrame(deltaMs: number): void {
    if (this.phase !== 'playing' || !this.engine) {
      this.simAccumulator = 0;
      return;
    }
    const dtSec =
      typeof deltaMs === 'number' && Number.isFinite(deltaMs) && deltaMs > 0
        ? Math.min(deltaMs, 250) / 1000
        : FIXED_DT;
    this.simAccumulator += dtSec;
    // Cap catch-up ticks to 2 per frame so a single 6ms spike never cascades into a 24ms multi-room freeze!
    let steps = 0;
    while (this.simAccumulator >= FIXED_DT - 1e-6 && steps < 2) {
      this.simAccumulator -= FIXED_DT;
      steps++;
      this.onSimulationTick();
      if (this.phase !== 'playing' || !this.engine) {
        this.simAccumulator = 0;
        return;
      }
    }
    if (steps >= 2) {
      this.simAccumulator = Math.min(this.simAccumulator, FIXED_DT * 1.5);
    }
  }

  private onSimulationTick(): void {
    // Skip simulation work completely while waiting in lobby / finished!
    if (this.phase !== 'playing' || !this.engine) return;

    const t0 = performance.now();
    try {
      this.simTick += 1;

      // Always simulate at exact deterministic FIXED_DT (never skip 20Hz delta ticks or alter physics!)
      this.engine.fixedStep(FIXED_DT, true);

      const prevPhase = this.lastBroadcastPhase;
      const curPhase = this.engine.turnMachine.phase;
      const phaseChanged = curPhase !== this.lastBroadcastPhase;
      if (phaseChanged) {
        this.lastBroadcastPhase = curPhase;
        const curTurn = this.engine.turnMachine.turnCount;
        if (curPhase === 'PLAYER_CONTROL' && curTurn !== this.lastTrackedTurnNumber) {
          this.lastTrackedTurnNumber = curTurn;
          const activeW = this.engine.getActiveWorm();
          this.lastTurnOwnerPlayerId =
            activeW && !activeW.botControlled ? activeW.ownerPlayerId : undefined;
          if (activeW?.botControlled && activeW.ownerPlayerId) {
            this.cpuCoveredPlayerIds.add(activeW.ownerPlayerId);
          }
          this.turnHadHumanInput = false;
        } else if (
          prevPhase === 'PLAYER_CONTROL' &&
          curPhase === 'SETTLING' &&
          this.lastTurnOwnerPlayerId &&
          !this.turnHadHumanInput
        ) {
          const afkId = this.lastTurnOwnerPlayerId;
          const p = this.players.get(afkId);
          if (p && p.connected) {
            const strikes = (this.afkTimeouts.get(afkId) ?? 0) + 1;
            this.afkTimeouts.set(afkId, strikes);
            if (strikes === 1) {
              this.pushChat(
                undefined,
                'Sistema',
                -1,
                `⚠️ Aviso AFK para ${p.name}: si agotas otro turno sin actuar, un bot tomará el control.`,
                true,
              );
            } else if (strikes >= 2) {
              this.afkTakenOverIds.add(afkId);
              this.engine.setPlayerBotOverride(afkId, true);
              // Do NOT apply immediate -24 ELO here: if the player reclaims control before match end, no penalty!
              this.pushChat(
                undefined,
                'Sistema',
                -1,
                `🤖 ${p.name} estuvo AFK 2 turnos seguidos: la IA toma el control (pulsa cualquier tecla para retomarlo).`,
                true,
              );
            }
          }
        }
      }

      if (curPhase === 'MATCH_OVER') {
        const finalEvents = this.pendingEvents;
        this.pendingEvents = [];
        const finalCarves = this.pendingCarves;
        this.pendingCarves = [];
        if (finalCarves.length > 0) {
          for (const op of finalCarves) {
            if (op.kind === 'circle') {
              this.broadcast('terrain_carved', {
                cx: op.cx,
                cy: op.cy,
                radius: op.radius,
                v: this.engine.terrainVersion,
              });
            } else if (op.kind === 'beam') {
              this.broadcast('terrain_beam_carved', {
                x0: op.x0,
                y0: op.y0,
                x1: op.x1,
                y1: op.y1,
                radius: op.radius,
                v: this.engine.terrainVersion,
              });
            }
          }
        }
        if (finalEvents.length > 0) {
          this.broadcast('engine_events', finalEvents);
        }
        this.clearSurrenderTimers();
        this.phase = 'finished';
        this.autoDispose = true;
        // Authoritatively record online match balance telemetry ONCE on the server!
        balanceTelemetryStore.recordFromMatchSummary(this.engine.matchSummary);

        if (this.tournament.isActive() && this.engine.matchSummary) {
          const curMatch = this.tournament.getCurrentMatch();
          let winnerId: string | null = null;
          let tieReason = '';
          const pA = curMatch?.playerAId ? this.players.get(curMatch.playerAId) : undefined;
          const pB = curMatch?.playerBId ? this.players.get(curMatch.playerBId) : undefined;
          const aConnected = Boolean(pA?.connected);
          const bConnected = Boolean(pB?.connected);

          if (this.engine.matchSummary.isDraw) {
            // Deterministic tiebreaker so tournament brackets NEVER deadlock indefinitely on draws!
            const sA = this.engine.matchSummary.teamStats.find((t) => t.teamId === 'team_1');
            const sB = this.engine.matchSummary.teamStats.find((t) => t.teamId === 'team_2');
            const dmgA = sA?.totalDamageDealt ?? 0;
            const dmgB = sB?.totalDamageDealt ?? 0;
            if (aConnected && !bConnected && curMatch?.playerAId) {
              winnerId = curMatch.playerAId;
              tieReason = 'por conexión activa';
            } else if (!aConnected && bConnected && curMatch?.playerBId) {
              winnerId = curMatch.playerBId;
              tieReason = 'por conexión activa';
            } else if (dmgA !== dmgB && curMatch) {
              winnerId = dmgA > dmgB ? curMatch.playerAId : curMatch.playerBId;
              tieReason = `por mayor daño (${Math.max(dmgA, dmgB)} vs ${Math.min(dmgA, dmgB)})`;
            } else if (curMatch?.playerAId) {
              winnerId = curMatch.playerAId;
              tieReason = 'por mejor cabeza de serie';
            }
          } else {
            const winIdx = this.engine.matchSummary.winnerTeamId === 'team_1' ? 0 : 1;
            const rawWinnerId = winIdx === 0 ? curMatch?.playerAId : curMatch?.playerBId;
            const otherId = winIdx === 0 ? curMatch?.playerBId : curMatch?.playerAId;
            const rawWinnerConnected = winIdx === 0 ? aConnected : bConnected;
            const otherConnected = winIdx === 0 ? bConnected : aConnected;
            // Never allow an absent/disconnected player to advance via CPU victory!
            if (!rawWinnerConnected && otherConnected && otherId) {
              winnerId = otherId;
              tieReason = 'por desconexión del rival (CPU no clasifica)';
            } else {
              winnerId = rawWinnerId ?? null;
            }
          }

          if (winnerId) {
            if (tieReason) {
              const wName =
                winnerId === curMatch?.playerAId ? curMatch?.playerAName : curMatch?.playerBName;
              this.pushChat(
                undefined,
                'Sistema',
                -1,
                `🏆 Desempate del torneo: ${wName ?? 'Ganador'} avanza ${tieReason}.`,
                true,
              );
            }
            const nextBracket = this.tournament.recordWinner(winnerId);
            if (nextBracket?.championName) {
              this.pushChat(
                undefined,
                'Sistema',
                -1,
                `🏆 ¡${nextBracket.championName} se corona CAMPEÓN DEL TORNEO!`,
                true,
              );
              const prev = this.tournament.getPreviousRoomSettings();
              if (prev) {
                this.settings.mode = prev.mode;
                this.settings.fillWithBots = prev.fillWithBots;
                this.maxClients = maxPerTeamFor(prev.mode) * 2 + MAX_SPECTATORS;
              }
            } else {
              const nextMatch = this.tournament.getCurrentMatch();
              if (nextMatch) {
                this.pushChat(
                  undefined,
                  'Sistema',
                  -1,
                  `🏆 Siguiente cruce del torneo: ${nextMatch.playerAName ?? '?'} vs ${nextMatch.playerBName ?? '?'}.`,
                  true,
                );
              }
            }
          }
        }
        presenceRegistry.clearActiveMatchesForRoom(this.roomId);
        this.broadcastFullSnapshot();
        this.syncRegistry();
        this.broadcastLobbyState();
        // Defer synchronous SQLite ranking write safely with try/catch so errors never crash the process!
        const finishedEngine = this.engine;
        setImmediate(() => {
          try {
            this.recordMatchRanking(finishedEngine);
            if (this.lastRankingDeltas.length > 0) {
              this.broadcast('ranking_update', this.lastRankingDeltas);
            }
          } catch (err) {
            console.error(`[PokeMatchRoom ${this.roomId}] recordMatchRanking error:`, err);
          }
        });
        // Release heavy 2.6MB terrain & engine memory after victory screen has settled!
        this.finishedEngineCleanupTimer = setTimeout(() => {
          this.finishedEngineCleanupTimer = null;
          if (this.phase === 'finished') {
            this.engine = null;
            this.carveHistory = [];
          }
        }, 8_000);
        return;
      }

      // Consistent 20Hz cadence (avoid mid-cadence phase-change deltas that reset client interpolation!)
      // Bundle events + terrain carves + state delta in ONE single WS frame!
      if (this.simTick % 3 === 0) {
        this.broadcastDeltaSnapshot();
      }

      // Broadcast lightweight ping table every ~3s during match
      this.pingBroadcastCounter++;
      if (this.pingBroadcastCounter >= 180) {
        this.pingBroadcastCounter = 0;
        const pings: Record<string, number> = {};
        for (const p of this.players.values()) {
          if (p.connected && p.pingMs !== undefined) {
            pings[p.playerId] = p.pingMs;
          }
        }
        this.broadcast('pings_update', pings);
      }
    } finally {
      roomRegistry.recordTickDuration(performance.now() - t0);
    }
  }

  private recordMatchRanking(eng: GameEngine | null = this.engine): void {
    // STRICT RANKED RULE: ONLY matched Ranked matches with NO bots and real humans on both teams affect ELO!
    if (!this.isRankedMatch || this.matchHadBots) {
      this.lastRankingDeltas = [];
      return;
    }
    if (!eng || !eng.matchSummary) return;
    const summary = eng.matchSummary;
    const winnerTeamIndex: OnlineTeamSide | null = summary.isDraw
      ? null
      : summary.winnerTeamId === 'team_1'
        ? 0
        : summary.winnerTeamId === 'team_2'
          ? 1
          : null;

    const activeParticipants: LobbyPlayerInfo[] = [];
    let hasTeam0 = false;
    let hasTeam1 = false;
    for (const p of this.players.values()) {
      if (!this.participatingPlayerIds.has(p.playerId)) continue;
      activeParticipants.push(p);
      if (p.teamIndex === 0) hasTeam0 = true;
      else hasTeam1 = true;
    }
    if (!hasTeam0 || !hasTeam1) {
      this.lastRankingDeltas = [];
      return;
    }

    const durationSec = this.matchStartedAt
      ? Math.max(0, (Date.now() - this.matchStartedAt) / 1000)
      : 0;
    const totalTurns = eng.turnMachine.turnCount;

    let totalDamageAll = 0;
    for (const p of activeParticipants) {
      totalDamageAll += summary.playerStats?.[p.playerId]?.damageDealt ?? 0;
    }

    // Anti-ELO-farming via early surrender: without real combat (>= 40 total damage, >= 45s, >= 3 turns)
    // nobody may GAIN ELO, but the surrendering team still takes a normal loss so surrendering is
    // never a free way to dodge a match that is going badly.
    const earlySurrender =
      this.endedBySurrender && (totalDamageAll < 40 || durationSec < 45 || totalTurns < 3);

    // If the CPU played turns for a human on exactly one side and that side won, the other side
    // effectively lost (partly) to a bot: they must not lose ELO for it.
    let coveredTeam0 = false;
    let coveredTeam1 = false;
    for (const p of activeParticipants) {
      if (!this.cpuCoveredPlayerIds.has(p.playerId)) continue;
      if (p.teamIndex === 0) coveredTeam0 = true;
      else coveredTeam1 = true;
    }
    if (!summary.isDraw && winnerTeamIndex !== null && coveredTeam0 !== coveredTeam1) {
      const coveredSide: OnlineTeamSide = coveredTeam0 ? 0 : 1;
      if (winnerTeamIndex === coveredSide) {
        // Prevent ELO inflation from disconnecting a turn to let CPU play: void ELO change when winner had CPU assist!
        this.lastRankingDeltas = [];
        return;
      }
    }

    const now = Date.now();
    const participants: RankedParticipantInput[] = activeParticipants.map((p) => {
      const exact = summary.playerStats?.[p.playerId];
      let abandoned = this.abandonedPlayerIds.has(p.playerId);
      let excluded = false;
      // Only penalize AFK if STILL AFK at match end, or disconnected for >= 45s (never punish a 2s blip!)
      const droppedAt = this.disconnectedAtByPlayerId.get(p.playerId);
      const longDisconnect = !p.connected && droppedAt !== undefined && now - droppedAt >= 45_000;
      const stillAfk = this.afkTakenOverIds.has(p.playerId);
      if (!abandoned && (longDisconnect || stillAfk)) {
        if (!summary.isDraw && winnerTeamIndex === p.teamIndex) {
          // Their team still won (with CPU cover): no penalty, but no win credit either.
          excluded = true;
        } else if (totalTurns >= 3 && durationSec >= 30) {
          this.abandonedPlayerIds.add(p.playerId);
          accountStore.applyAbandonPenalty(p.playerId, this.settings.mode);
          abandoned = true;
        }
      }
      return {
        playerId: p.playerId,
        displayName: p.name,
        teamIndex: p.teamIndex,
        damageDealt: exact?.damageDealt ?? 0,
        kos: exact?.kos ?? 0,
        abandoned,
        excluded,
      };
    });

    if (earlySurrender) {
      const surrendered = this.surrenderedTeamIndex;
      if (surrendered === null) {
        this.lastRankingDeltas = [];
        return;
      }
      this.lastRankingDeltas = accountStore.recordRankedMatch(
        this.settings.mode,
        participants,
        surrendered === 0 ? 1 : 0,
        false,
        { totalTurns, durationSec, lossesOnly: true },
      );
      return;
    }

    this.lastRankingDeltas = accountStore.recordRankedMatch(
      this.settings.mode,
      participants,
      winnerTeamIndex,
      summary.isDraw,
      {
        totalTurns,
        durationSec,
      },
    );
  }

  private broadcastFullSnapshot(): void {
    if (!this.engine) return;
    this.broadcast('state_sync', this.engine.getNetworkSnapshot(this.simTick));
  }

  private broadcastDeltaSnapshot(): void {
    if (!this.engine) return;
    const events = this.pendingEvents.length > 0 ? this.pendingEvents : null;
    const carves = this.pendingCarves.length > 0 ? this.pendingCarves : null;
    if (events) this.pendingEvents = [];
    if (carves) this.pendingCarves = [];

    let delta = this.engine.getNetworkDeltaSnapshot(this.simTick);
    if (!delta && (events || carves)) {
      delta = {
        d: 1,
        tk: this.simTick,
        tv: this.engine.terrainVersion,
        et: Math.round(this.engine.elapsedTime * 10) / 10,
      };
    }
    if (delta) {
      if (events) delta.ev = events;
      if (carves) delta.cv = carves;
      this.broadcast('state_sync', delta);
    }
  }

  private pushChat(
    senderId: string | undefined,
    senderName: string,
    teamIndex: OnlineTeamSide | -1,
    text: string,
    system: boolean,
    except?: Client,
    channel: ChatChannel = 'all',
  ): void {
    const msg: OnlineChatMessage = {
      id: `chat_${this.chatSeq++}`,
      senderId,
      senderName,
      teamIndex,
      channel,
      text,
      timestamp: Date.now(),
      system,
    };
    if (channel === 'all') {
      this.chat.push(msg);
      if (this.chat.length > 40) this.chat.shift();
      this.broadcast('chat_msg', msg, except ? { except } : undefined);
    } else {
      // Team-only chat: deliver only to teammates!
      for (const c of this.clients) {
        if (except && c.sessionId === except.sessionId) continue;
        const p = this.getPlayerByClient(c);
        if (p && p.teamIndex === teamIndex) {
          c.send('chat_msg', msg);
        }
      }
    }
  }

  private getLobbySnapshot(
    includeChat: boolean = false,
    viewerTeamIndex?: OnlineTeamSide,
    isSpectatorViewer: boolean = false,
  ): LobbySnapshot {
    const partyLabelMap = new Map<string, string>();
    const players: LobbyPlayerInfo[] = [];
    for (const p of this.players.values()) {
      let partyLabel: string | undefined;
      if (p.partyCode) {
        partyLabel = partyLabelMap.get(p.partyCode);
        if (!partyLabel) {
          partyLabel = String.fromCharCode(65 + (partyLabelMap.size % 26));
          partyLabelMap.set(p.partyCode, partyLabel);
        }
      }
      players.push({
        ...p,
        sessionId: p.isHost ? p.sessionId : '',
        partyCode: partyLabel,
      });
    }

    // Hide rival team's surrender votes AND hide all surrender votes from spectators!
    const activeSurrenderMap: Partial<Record<OnlineTeamSide, SurrenderVoteState>> = {};
    if (!isSpectatorViewer) {
      if (viewerTeamIndex !== undefined) {
        const own = this.surrenderVotes[viewerTeamIndex];
        if (own) activeSurrenderMap[viewerTeamIndex] = own;
      } else {
        if (this.surrenderVotes[0]) activeSurrenderMap[0] = this.surrenderVotes[0];
        if (this.surrenderVotes[1]) activeSurrenderMap[1] = this.surrenderVotes[1];
      }
    }

    return {
      roomId: this.roomId,
      roomCode: this.settings.roomCode,
      phase: this.phase,
      countdownSeconds: this.countdownSeconds,
      isRankedMatch: this.isRankedMatch,
      isMatchedRoom: this.isMatchedRoom,
      roomLocked: this.roomLocked,
      spectatorsCount: this.spectators.size,
      tournament: this.tournament.getSnapshot(),
      settings: this.settings,
      players,
      hostSessionId: this.hostSessionId,
      ...(includeChat && !isSpectatorViewer ? { chat: [...this.chat] } : {}),
      rematchVotes: Array.from(this.rematchVotes),
      stayAsTeamVotes: Array.from(this.stayAsTeamVotes),
      surrenderVote: isSpectatorViewer
        ? null
        : viewerTeamIndex !== undefined
          ? this.surrenderVotes[viewerTeamIndex] ?? null
          : this.surrenderVotes[0] ?? this.surrenderVotes[1] ?? null,
      surrenderVotes: activeSurrenderMap,
    };
  }

  private broadcastLobbyState(except?: Client): void {
    // Always deliver spectators a clean snapshot without team surrender votes!
    if (this.surrenderVotes[0] || this.surrenderVotes[1] || this.spectators.size > 0) {
      const snap0 = this.getLobbySnapshot(false, 0, false);
      const snap1 = this.getLobbySnapshot(false, 1, false);
      const snapSpec = this.getLobbySnapshot(false, undefined, true);
      for (const c of this.clients) {
        if (except && c.sessionId === except.sessionId) continue;
        if (this.spectators.has(c.sessionId)) {
          c.send('lobby_state', snapSpec);
          continue;
        }
        const p = this.getPlayerByClient(c);
        c.send('lobby_state', p?.teamIndex === 1 ? snap1 : snap0);
      }
      return;
    }
    this.broadcast('lobby_state', this.getLobbySnapshot(false), except ? { except } : undefined);
  }

  private syncRegistry(): void {
    let connectedCount = 0;
    let hostName = 'Sala Pública';
    for (const p of this.players.values()) {
      if (p.connected) connectedCount++;
      if (p.isHost) hostName = p.name;
    }
    roomRegistry.setRoomPlayerCount(this.roomId, connectedCount);

    if (this.settings.privacy === 'public' && !this.isMatchedRoom && !this.roomLocked) {
      roomRegistry.upsertPublicListing({
        roomId: this.roomId,
        roomCode: this.settings.roomCode,
        mode: this.settings.mode,
        playersCount: connectedCount,
        maxPlayers: maxPerTeamFor(this.settings.mode) * 2,
        phase: this.phase,
        biome: this.settings.biome,
        hostName,
      });
    } else {
      roomRegistry.removePublicListing(this.roomId);
    }
  }
}
