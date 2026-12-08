import { AuthContext, Client, Room } from '@colyseus/core';
import { BIOMES, TOPOGRAPHIES } from '../../src/data/biomes';
import { PokemonSkinId } from '../../src/data/pokemonSkins';
import { GameEngine } from '../../src/engine/GameEngine';
import { EngineEvent, MatchSchemeId } from '../../src/engine/types';
import {
  LobbyPlayerInfo,
  LobbySettings,
  MapPingPayload,
  MatchRankingDelta,
  OnlineChatMessage,
  OnlineRoomMode,
  OnlineRoomPrivacy,
  OnlineTeamIndex,
  QuickEmoteId,
  SurrenderVoteState,
  TerrainCarveOp,
} from '../../src/net/protocol';
import { ExpectedPlayerAssignment } from '../MatchmakerService';
import { presenceRegistry } from '../presenceRegistry';
import { roomRegistry } from '../roomRegistry';
import { serverMetrics } from '../serverMetrics';
import { connectionGuard } from '../security/ConnectionGuard';
import { INTERNAL_MATCHMAKER_TOKEN, RoomMessageGuard } from '../security/roomSecurity';
import { TournamentManager } from './TournamentManager';
import {
  MatchRoomCreateOptions,
  MatchRoomJoinOptions,
  VALID_BIOME_IDS,
  VALID_TOPO_IDS,
  VALID_SCHEME_IDS,
  MAX_SPECTATORS,
  maxPlayersFor,
  sanitizeMapSeed,
} from './match/roomShared';
import {
  isRoomMode,
  onlineTeamColor,
  sanitizeCustomBots,
  sanitizeWormsPerPlayer,
} from '../../src/net/onlineTeams';
import * as connHandlers from './match/connectionHandlers';
import * as lobbyHandlers from './match/lobbyHandlers';
import * as postMatchHandlers from './match/postMatchHandlers';
import * as socialHandlers from './match/socialHandlers';
import * as gameplayHandlers from './match/gameplayHandlers';
import * as sessionSys from './match/sessionLifecycle';
import * as lobbySys from './match/lobbyState';
import * as matchSys from './match/matchLifecycle';
import * as simSys from './match/simulation';

/** A room that declines to be created/joined on purpose (shown to the player, never logged as a bug). */
export class RoomRefusedError extends Error {}

export class PokeMatchRoom extends Room {
  /**
   * Hard per-client cap across ALL message types (Colyseus defaults to Infinity). Legit clients send
   * input on key changes and aim at most ~30/s, so this only trips on floods: binary frames, requests
   * or unregistered types that bypass the per-type RoomMessageGuard limits. Over the cap = disconnect.
   */
  override maxMessagesPerSecond = 120;
  settings!: LobbySettings;
  phase: 'lobby' | 'countdown' | 'playing' | 'finished' = 'lobby';
  countdownSeconds: number = 0;
  defaultCountdownSeconds: number = 3;
  countdownTimer: ReturnType<typeof setInterval> | null = null;
  autoStartGraceTimer: ReturnType<typeof setTimeout> | null = null;

  players = new Map<string, LobbyPlayerInfo>(); // keyed by playerId
  sessionToPlayerId = new Map<string, string>();
  spectators = new Map<string, { playerId: string; name: string }>(); // sessionId -> read-only spectator
  tournament = new TournamentManager();
  playerChargeStartMs = new Map<string, number>();
  cachedTerrainRleVersion = -1;
  cachedTerrainRle: number[] | null = null;
  expectedAssignments = new Map<string, ExpectedPlayerAssignment>();
  autoStartRoom: boolean = false;
  isMatchedRoom: boolean = false;
  isRankedMatch: boolean = false;
  matchHadBots: boolean = false;
  participatingPlayerIds = new Set<string>();
  hostSessionId: string = '';

  chat: OnlineChatMessage[] = [];
  chatSeq = 1;
  private pingSeq = 1;
  rematchVotes = new Set<string>();
  stayAsTeamVotes = new Set<string>();
  /** Post-match "stay as a group" parties, keyed by lobby team index (two-sided rooms only). */
  stayPartyInfoByTeam = new Map<OnlineTeamIndex, { partyRoomId: string; partyCode: string }>();
  stayPartyCreatingByTeam = new Set<OnlineTeamIndex>();
  /** Open surrender votes and their expiry timers, keyed by lobby team index. */
  surrenderVotes = new Map<OnlineTeamIndex, SurrenderVoteState>();
  surrenderTimers = new Map<OnlineTeamIndex, ReturnType<typeof setTimeout>>();
  endedBySurrender: boolean = false;
  matchExceptionCount: number = 0;
  lastFootstepBroadcastAt: number = 0;
  surrenderedTeamIndex: OnlineTeamIndex | null = null;
  /** Humans for whom the CPU actually played at least one turn this match (disconnect / AFK cover). */
  cpuCoveredPlayerIds = new Set<string>();

  engine: GameEngine | null = null;
  carveHistory: TerrainCarveOp[] = [];
  carveHistoryStartVersion: number = 0;
  pendingCarves: TerrainCarveOp[] = [];
  pendingEvents: EngineEvent[] = [];
  simTick: number = 0;
  simAccumulator: number = 0;
  lastBroadcastPhase: string = '';
  lastRankingDeltas: MatchRankingDelta[] = [];
  emptyMatchDisposeTimer: ReturnType<typeof setTimeout> | null = null;
  finishedEngineCleanupTimer: ReturnType<typeof setTimeout> | null = null;
  pingBroadcastCounter: number = 0;
  private simLoopTimer: ReturnType<typeof setInterval> | null = null;
  private lastSimFrameAt: number = 0;

  // Per-client rate limit & security tracking
  rateTimestamps = new Map<string, number>();
  rateWindows = new Map<string, { count: number; resetAt: number }>();
  messageGuard = new RoomMessageGuard();
  sessionIp = new Map<string, string>();
  sessionGuestToken = new Map<string, string>();
  creatorKey?: string;
  originalHostPlayerId?: string;
  matchStartedAt: number = 0;
  abandonedPlayerIds = new Set<string>();
  disconnectedAtByPlayerId = new Map<string, number>();
  recentlyLeftLobby = new Map<string, number>();
  lastJoinLeaveChatAt = new Map<string, number>();
  afkTimeouts = new Map<string, number>();
  afkTakenOverIds = new Set<string>();
  turnHadHumanInput: boolean = false;
  lastTrackedTurnNumber: number = -1;
  lastTurnOwnerPlayerId: string | undefined = undefined;
  roomLocked: boolean = false;
  serverPingProbe = new Map<string, { token: number; sentAt: number }>();
  pingProbeSeq = 1;
  initialMatchInitSent = new Set<string>();

  override onCreate(options: MatchRoomCreateOptions = {}): void {
    // SECURITY FIX: Only MatchmakerService (authenticated with INTERNAL_MATCHMAKER_TOKEN) may set
    // ranked/matched/autoStart/expectedAssignments flags! Untrusted clients can NEVER forge Ranked matches.
    const isInternalMatchmaker = options.internalToken === INTERNAL_MATCHMAKER_TOKEN;
    // Overload guard: a saturated process refuses NEW rooms instead of slowing every live match.
    // (Matchmade rooms are exempt: their players already waited in the queue.)
    if (!isInternalMatchmaker && serverMetrics.isOverloaded()) {
      throw new RoomRefusedError('El servidor está a tope ahora mismo. Inténtalo en unos segundos.');
    }
    // Custom (multi-team) rooms are a "with friends" feature: never matchmade, always private
    const mode: OnlineRoomMode = isRoomMode(options.mode)
      ? isInternalMatchmaker && options.mode === 'custom'
        ? '4v4'
        : options.mode
      : '4v4';
    const privacy: OnlineRoomPrivacy =
      isInternalMatchmaker || mode === 'custom'
        ? 'private'
        : options.privacy === 'public'
          ? 'public'
          : 'private';
    const roomCode = roomRegistry.allocateMatchCode(this.roomId);

    // Reserve separate slots for up to MAX_SPECTATORS so spectators NEVER steal player slots!
    this.maxClients = maxPlayersFor(mode) + MAX_SPECTATORS;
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
      mapSeed: sanitizeMapSeed(options.mapSeed),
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
        typeof options.fillWithBots === 'boolean'
          ? options.fillWithBots
          : !this.isRankedMatch && mode !== 'custom',
      chessClockEnabled: this.isRankedMatch,
      chessClockSeconds: 180,
      chessClockIncrement: 8,
      legendaryEventEnabled: true,
      wormsPerPlayer: sanitizeWormsPerPlayer(options.wormsPerPlayer),
      balanceTeams: typeof options.balanceTeams === 'boolean' ? options.balanceTeams : true,
      customBots: mode === 'custom' ? sanitizeCustomBots(options.customBots, []) : [],
    };

    roomRegistry.registerKickHandler(this.roomId, {
      kickPlayer: (playerId, reason) => this.kickPlayerById(playerId, reason),
      kickIp: (ip, reason) => this.kickClientsByIp(ip, reason),
      isMatchInProgress: () => this.phase === 'playing' && this.engine !== null,
      notifyDraining: () => {
        if (this.phase === 'countdown') lobbySys.cancelCountdown(this);
        lobbySys.pushChat(this,
          undefined,
          'Sistema',
          -1,
          this.phase === 'playing'
            ? '⚠️ El servidor se reiniciará en cuanto termine esta partida (podéis acabarla con normalidad).'
            : '⚠️ El servidor se va a reiniciar: no se pueden empezar partidas nuevas ahora mismo.',
          true,
        );
        lobbySys.broadcastLobbyState(this);
      },
    });

    void this.setMetadata({
      roomCode,
      mode,
      privacy,
      isMatchedRoom: this.isMatchedRoom,
    });

    this.registerMessageHandlers();
    // The 60 Hz simulation loop only runs while a match is being played (see startSimulationLoop)
    lobbySys.syncRegistry(this);

    if (this.autoStartRoom) {
      this.scheduleMatchedGraceStart(15_000);
    }
  }

  /**
   * Starts the 60 Hz fixed-step loop for a match. Lobbies, countdowns and finished rooms never pay
   * for it: the loop stops itself as soon as the room leaves the 'playing' phase.
   * (Own timer instead of Colyseus setSimulationInterval, whose interval can't be fully released
   * through the public API; errors are still routed to onUncaughtException as 'setTimestep'.)
   */
  startSimulationLoop(): void {
    if (this.simLoopTimer) return;
    this.lastSimFrameAt = performance.now();
    this.simLoopTimer = setInterval(() => {
      const now = performance.now();
      const deltaMs = now - this.lastSimFrameAt;
      this.lastSimFrameAt = now;
      try {
        simSys.onSimulationFrame(this, deltaMs);
      } catch (err) {
        this.onUncaughtException(err instanceof Error ? err : new Error(String(err)), 'setTimestep');
      }
    }, 1000 / 60);
  }

  get isSimulationLoopRunning(): boolean {
    return this.simLoopTimer !== null && this.simLoopTimer !== undefined;
  }

  stopSimulationLoop(): void {
    if (!this.simLoopTimer) return;
    clearInterval(this.simLoopTimer);
    this.simLoopTimer = null;
  }

  scheduleMatchedGraceStart(delayMs: number): void {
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
            lobbySys.pushChat(this,
              undefined,
              'Sistema',
              -1,
              '⚠️ Un jugador no conectó a tiempo: la partida pasa a CASUAL (sin cambios de ELO) con bots cubriendo su hueco.',
              true,
            );
          }
          lobbySys.beginCountdown(this, this.defaultCountdownSeconds);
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
    const rootCause = (err as Error & { cause?: unknown }).cause;
    // Expected refusal (e.g. overload guard): the client gets the message, nothing to log
    if (rootCause instanceof RoomRefusedError || err instanceof RoomRefusedError) return;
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
    // onCreate failures are rethrown by Colyseus, which aborts the creation itself: disconnecting
    // here would throw "cannot disconnect during onCreate()" and hide the real error from the client
    if (methodName === 'onCreate') return;
    const isFatalLifecycle =
      methodName === 'onDispose' ||
      methodName === 'setTimestep' ||
      methodName === 'setFixedTimestep' ||
      methodName === 'setSimulationInterval' ||
      methodName === 'onSimulationInterval';
    if (isFatalLifecycle) {
      matchSys.abortMatchAfterError(this, 'La sala encontró un error interno inesperado y se cerrará.', true);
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
        matchSys.abortMatchAfterError(this,
          'La partida se ha anulado por un error interno del servidor (no cuenta para el ranking).',
          false,
        );
      }
    }
  }

  allowCooldown(key: string, minMs: number): boolean {
    const now = Date.now();
    const last = this.rateTimestamps.get(key) ?? 0;
    if (now - last < minMs) return false;
    this.rateTimestamps.set(key, now);
    return true;
  }

  allowWindow(key: string, maxPerSec: number): boolean {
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
    connHandlers.registerConnectionHandlers(this);
    lobbyHandlers.registerLobbyHandlers(this);
    postMatchHandlers.registerPostMatchHandlers(this);
    socialHandlers.registerSocialHandlers(this);
    gameplayHandlers.registerGameplayHandlers(this);
  }

  reclaimPlayerControl(player: LobbyPlayerInfo): void {
    if (!this.engine || !this.afkTakenOverIds.has(player.playerId)) return;
    this.afkTakenOverIds.delete(player.playerId);
    this.afkTimeouts.delete(player.playerId);
    this.engine.setPlayerBotOverride(player.playerId, false, false);
    this.turnHadHumanInput = true;
    lobbySys.pushChat(this,
      undefined,
      'Sistema',
      -1,
      `✅ ${player.name} ha vuelto y retoma el control de sus worms.`,
      true,
    );
    matchSys.broadcastDeltaSnapshot(this);
  }

  broadcastTeamPing(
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
      color: onlineTeamColor(player.teamIndex),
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
    return sessionSys.onAuth(this, _client, options, context);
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
    return sessionSys.onJoin(this, client, options, auth);
  }

  override onLeave(client: Client, code?: number): void {
    return sessionSys.onLeave(this, client, code);
  }

  override onDispose(): void {
    this.stopSimulationLoop();
    lobbySys.cancelCountdown(this);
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
    lobbySys.clearSurrenderTimers(this);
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

  getPlayerByClient(client: Client): LobbyPlayerInfo | undefined {
    const pid = this.sessionToPlayerId.get(client.sessionId);
    return pid ? this.players.get(pid) : undefined;
  }

  getTeamPlayers(teamIndex: OnlineTeamIndex): LobbyPlayerInfo[] {
    return Array.from(this.players.values()).filter((p) => p.teamIndex === teamIndex);
  }
}
