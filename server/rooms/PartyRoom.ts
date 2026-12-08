import { AuthContext, Client, Room } from '@colyseus/core';
import { POKEMON_SKINS, PokemonSkinId } from '../../src/data/pokemonSkins';
import {
  ClientUpdateProfileMessage,
  getRankTierForElo,
  MatchFoundPayload,
  OnlineChatMessage,
  OnlineGameMode,
  OnlineQueueType,
  PartyMemberInfo,
  PartySnapshot,
  ReadyCheckState,
} from '../../src/net/protocol';
import { matchmakerService, QueuedPartyEntry } from '../MatchmakerService';
import { presenceRegistry } from '../presenceRegistry';
import { roomRegistry } from '../roomRegistry';
import { connectionGuard } from '../security/ConnectionGuard';
import { isReservedDisplayName, resolveRoomAuth, RoomMessageGuard } from '../security/roomSecurity';
import {
  sanitizeChatMessage,
  sanitizeDisplayName,
} from '../security/textSanitizer';
import { accountStore } from '../storage/AccountStore';

interface PartyCreateOptions {
  mode?: OnlineGameMode;
  queueType?: OnlineQueueType;
  autoQueue?: boolean;
  skipReadyCheck?: boolean;
}

interface PartyJoinOptions {
  authToken?: string;
  guestToken?: string;
  playerId?: string;
  name?: string;
  skinId?: PokemonSkinId;
}

const VALID_SKIN_IDS = new Set<string>(POKEMON_SKINS.map((s) => s.id));

function sanitizeSkinId(raw: unknown): PokemonSkinId {
  if (typeof raw === 'string' && VALID_SKIN_IDS.has(raw)) {
    return raw as PokemonSkinId;
  }
  return POKEMON_SKINS[Math.floor(Math.random() * POKEMON_SKINS.length)].id;
}

function sanitizeName(raw: unknown, fallback: string): string {
  return sanitizeDisplayName(raw, fallback);
}

export class PartyRoom extends Room {
  /** Hard per-client cap across ALL message types (Colyseus defaults to Infinity). */
  override maxMessagesPerSecond = 40;
  private partyCode: string = '';
  private mode: OnlineGameMode = '4v4';
  private queueType: OnlineQueueType = 'ranked';
  private explicitQueueType: boolean = false;
  private skipReadyCheck: boolean = false;
  private leaderSessionId: string = '';
  private members = new Map<string, PartyMemberInfo>(); // keyed by sessionId
  private queueState: 'idle' | 'searching' | 'ready_check' | 'matched' = 'idle';
  private activeReadyCheck: ReadyCheckState | null = null;
  private autoQueueOnFirstJoin: boolean = false;
  private statusInterval: ReturnType<typeof setInterval> | null = null;
  /** True while a bot match is being created (each one costs a room + a 60 Hz engine). */
  private launchingWithBots = false;
  private lastBotLaunchAt = 0;
  private lastQueueStatusKey: string = '';
  private matchedResetTimer: ReturnType<typeof setTimeout> | null = null;
  private chat: OnlineChatMessage[] = [];
  private chatSeq = 1;
  private pendingMatchFound: MatchFoundPayload | null = null;
  private messageGuard = new RoomMessageGuard();
  private sessionIp = new Map<string, string>();
  private sessionGuestToken = new Map<string, string>();
  private serverPingProbe = new Map<string, { token: number; sentAt: number }>();
  private pingProbeSeq = 1;
  private creatorKey?: string;
  private originalLeaderPlayerId?: string;
  private disposed = false;

  override onCreate(options: PartyCreateOptions = {}): void {
    void this.setPrivate(true);
    this.mode = options?.mode === '1v1' ? '1v1' : '4v4';
    this.explicitQueueType = options?.queueType === 'casual' || options?.queueType === 'ranked';
    this.queueType = options?.queueType === 'casual' ? 'casual' : 'ranked';
    // Only allow skipReadyCheck inside automated Vitest suites (never in production!)
    this.skipReadyCheck = Boolean(process.env.VITEST && options?.skipReadyCheck);
    this.maxClients = this.mode === '1v1' ? 1 : 4;
    this.autoQueueOnFirstJoin = Boolean(options?.autoQueue);
    this.partyCode = roomRegistry.allocatePartyCode(this.roomId);

    roomRegistry.registerKickHandler(this.roomId, {
      kickPlayer: (playerId, reason) => this.kickPlayerById(playerId, reason),
      kickIp: (ip, reason) => this.kickClientsByIp(ip, reason),
    });

    void this.setMetadata({
      partyCode: this.partyCode,
      mode: this.mode,
      queueType: this.queueType,
    });

    this.onMessage('ping', (client, msg: { t?: number }) => {
      const ip = this.sessionIp.get(client.sessionId);
      const m = this.members.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'ping', { ip, userId: m?.playerId })) return;
      const safeT =
        msg && typeof msg === 'object' && typeof msg.t === 'number' && Number.isFinite(msg.t)
          ? Math.floor(msg.t)
          : Date.now();
      const probe = this.pingProbeSeq++;
      this.serverPingProbe.set(client.sessionId, { token: probe, sentAt: Date.now() });
      client.send('pong', { t: safeT, probe });
    });

    this.onMessage<{ probe?: number }>('ping_ack', (client, msg) => {
      const ip = this.sessionIp.get(client.sessionId);
      const m = this.members.get(client.sessionId);
      if (!m || !msg || typeof msg !== 'object' || typeof msg.probe !== 'number') return;
      if (!this.messageGuard.checkMessage(client, 'ping_ack', { ip, userId: m.playerId })) return;
      const pending = this.serverPingProbe.get(client.sessionId);
      if (pending && pending.token === msg.probe) {
        this.serverPingProbe.delete(client.sessionId);
        m.pingMs = Math.max(1, Math.min(999, Math.round(Date.now() - pending.sentAt)));
      }
    });

    this.onMessage('request_state', (client) => {
      const ip = this.sessionIp.get(client.sessionId);
      const member = this.members.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'request_state', { ip, userId: member?.playerId })) {
        return;
      }
      if (member) {
        client.send('session_identity', {
          playerId: member.playerId,
          guestToken: this.sessionGuestToken.get(client.sessionId),
        });
      }
      client.send('party_state', this.getPartySnapshot(true, member?.playerId));
      if (this.pendingMatchFound) {
        client.send('match_found', this.pendingMatchFound);
      }
    });

    this.onMessage<ClientUpdateProfileMessage>('update_profile', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      const m = this.members.get(client.sessionId);
      if (!m || this.queueState === 'searching' || this.queueState === 'ready_check') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: m.playerId })) return;
      if (msg.name !== undefined && !m.playerId.startsWith('acc_')) {
        const candidate = sanitizeName(msg.name, m.name);
        if (!isReservedDisplayName(candidate)) m.name = candidate;
      }
      if (msg.skinId !== undefined) m.skinId = sanitizeSkinId(msg.skinId);
      this.broadcastPartyState();
    });

    this.onMessage<{ mode?: OnlineGameMode }>('set_mode', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (client.sessionId !== this.leaderSessionId || this.queueState !== 'idle') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      const nextMode: OnlineGameMode = msg.mode === '1v1' ? '1v1' : '4v4';
      if (nextMode === '1v1' && this.members.size > 1) {
        client.send('room_error', {
          message: 'El modo 1vs1 es solo para 1 jugador en el grupo.',
        });
        return;
      }
      this.mode = nextMode;
      this.maxClients = nextMode === '1v1' ? 1 : 4;
      this.refreshMemberElos();
      this.broadcastPartyState();
    });

    this.onMessage<{ queueType?: OnlineQueueType }>('set_queue_type', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (client.sessionId !== this.leaderSessionId || this.queueState !== 'idle') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      this.queueType = msg.queueType === 'casual' ? 'casual' : 'ranked';
      this.broadcastPartyState();
    });

    this.onMessage<{ playerId?: string }>('kick_member', (client, msg) => {
      if (!msg || typeof msg !== 'object' || typeof msg.playerId !== 'string') return;
      if (client.sessionId !== this.leaderSessionId) return;
      if (this.queueState === 'ready_check' || this.queueState === 'matched') {
        client.send('room_error', {
          message: 'No puedes expulsar miembros durante la confirmación de partida.',
        });
        return;
      }
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      const target = Array.from(this.members.values()).find((m) => m.playerId === msg.playerId);
      if (!target || target.sessionId === this.leaderSessionId) return;
      if (this.originalLeaderPlayerId && target.playerId === this.originalLeaderPlayerId) {
        client.send('room_error', { message: 'No puedes expulsar al creador original del grupo.' });
        return;
      }
      // Room-scoped kick only: never globally revoke guest identity or block household IP
      this.messageGuard.markKicked(target.playerId, undefined, false);
      const targetClient = this.clients.find((c) => c.sessionId === target.sessionId);
      targetClient?.send('room_error', { message: 'Has sido expulsado del grupo por el líder.' });
      targetClient?.leave(4009, 'Kicked by party leader');
    });

    this.onMessage('start_queue', (client, msg?: { mode?: OnlineGameMode; queueType?: OnlineQueueType }) => {
      if (client.sessionId !== this.leaderSessionId) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      if (this.queueState !== 'idle') return;
      if (msg && typeof msg === 'object') {
        if (msg.mode === '1v1' && this.members.size === 1) {
          this.mode = '1v1';
          this.maxClients = 1;
        } else if (msg.mode === '4v4') {
          this.mode = '4v4';
          this.maxClients = 4;
        }
        if (msg.queueType === 'casual' || msg.queueType === 'ranked') {
          this.queueType = msg.queueType;
        }
      }
      this.enqueueParty();
    });

    this.onMessage('cancel_queue', (client) => {
      if (client.sessionId !== this.leaderSessionId) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      this.cancelQueue();
    });

    this.onMessage('match_join_failed', (client) => {
      if (!this.members.has(client.sessionId)) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      // Only unlock the whole party if the leader reports failure or no other members remain transitioning
      if (this.queueState === 'matched' && (client.sessionId === this.leaderSessionId || this.members.size <= 1)) {
        this.resetMatchedToIdle('No se pudo entrar a la sala encontrada. El grupo está listo de nuevo.');
      }
    });

    this.onMessage('accept_match', async (client) => {
      const m = this.members.get(client.sessionId);
      if (!m || !this.activeReadyCheck) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: m.playerId })) return;
      await matchmakerService.acceptReadyCheck(this.activeReadyCheck.matchTicketId, m.playerId);
    });

    this.onMessage('decline_match', (client) => {
      const m = this.members.get(client.sessionId);
      if (!m || !this.activeReadyCheck) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: m.playerId })) return;
      matchmakerService.declineReadyCheck(this.activeReadyCheck.matchTicketId, m.playerId);
    });

    this.onMessage('launch_with_bots', async (client) => {
      if (client.sessionId !== this.leaderSessionId) return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
      if (this.queueState === 'ready_check' || this.queueState === 'matched') return;
      // One launch at a time: spamming the button during the async room creation used to spin up
      // several bot rooms (each with its own 60 Hz simulation) before the party flipped to 'matched'.
      const now = Date.now();
      if (this.launchingWithBots || now - this.lastBotLaunchAt < 5000) return;
      // Launch standalone Casual bot match directly without touching Ranked queue or throwing double errors!
      const entry = this.buildQueueEntry('casual');
      if (!entry) return;
      this.launchingWithBots = true;
      this.lastBotLaunchAt = now;
      let ok: boolean;
      try {
        ok = await matchmakerService.launchStandaloneWithBots(entry);
      } finally {
        this.launchingWithBots = false;
      }
      if (!ok) {
        client.send('room_error', {
          message: 'No se pudo lanzar con bots en este instante. Inténtalo de nuevo.',
        });
      }
    });

    this.onMessage<{ text?: string }>('chat', (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      const m = this.members.get(client.sessionId);
      if (!m || typeof msg.text !== 'string') return;
      const ip = this.sessionIp.get(client.sessionId);
      if (!this.messageGuard.checkMessage(client, 'chat', { ip, userId: m.playerId })) {
        return;
      }
      const clean = sanitizeChatMessage(msg.text);
      if (!clean) return;
      if (this.messageGuard.isDuplicateChatSpam(client.sessionId, clean)) return;
      this.pushChat(m.playerId, m.name, clean, false);
    });
  }

  private startStatusPolling(): void {
    if (this.statusInterval) return;
    this.lastQueueStatusKey = '';
    this.statusInterval = setInterval(() => {
      try {
        if (this.queueState !== 'searching') {
          this.stopStatusPolling();
          return;
        }
        const status = matchmakerService.getStatusForEntry(this.roomId);
        if (!status) return;
        const key = `${status.queuedPlayers}|${status.eloRange}|${status.estimatedWaitSeconds}`;
        if (key !== this.lastQueueStatusKey) {
          this.lastQueueStatusKey = key;
          this.broadcast('queue_status', status);
        }
      } catch (err) {
        console.error(`[PartyRoom ${this.roomId}] statusInterval error:`, err);
      }
    }, 2000);
  }

  private stopStatusPolling(): void {
    if (this.statusInterval) {
      clearInterval(this.statusInterval);
      this.statusInterval = null;
    }
    this.lastQueueStatusKey = '';
  }

  private kickPlayerById(playerId: string, reason: string): void {
    for (const [sid, m] of this.members.entries()) {
      if (m.playerId === playerId) {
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
    console.error(`[PartyRoom ${this.roomId}] Uncaught exception in ${methodName}:`, err.message);
    // Do NOT destroy the whole party for a single bad handler call unless critical lifecycle failure
    if (methodName === 'onCreate' || methodName === 'onDispose') {
      void this.disconnect();
    }
  }

  override onAuth(
    _client: Client,
    options: PartyJoinOptions = {},
    context?: AuthContext,
  ): {
    playerId: string;
    isAccount: boolean;
    guestToken?: string;
    authenticatedName?: string;
    authenticatedSkin?: PokemonSkinId;
    elo: number;
    ip: string;
  } {
    const safeOpts = options && typeof options === 'object' ? options : {};
    const normalizedOpts = {
      authToken:
        typeof safeOpts.authToken === 'string' && !safeOpts.authToken.startsWith('gst_')
          ? safeOpts.authToken
          : undefined,
      guestToken:
        safeOpts.guestToken ??
        (typeof safeOpts.authToken === 'string' && safeOpts.authToken.startsWith('gst_')
          ? safeOpts.authToken
          : undefined),
      playerId: safeOpts.playerId,
    };

    const resolved = resolveRoomAuth(normalizedOpts, context);

    if (this.messageGuard.isKicked(resolved.playerId, resolved.ip, resolved.isAccount)) {
      connectionGuard.releaseConnection(resolved.ip);
      throw new Error('Has sido expulsado de este grupo.');
    }

    if (this.queueState !== 'idle') {
      connectionGuard.releaseConnection(resolved.ip);
      throw new Error('Este grupo ya está buscando o entrando a partida.');
    }

    if (this.members.size === 0 && !this.creatorKey) {
      if (!connectionGuard.canCreateRoom(resolved.playerId)) {
        connectionGuard.releaseConnection(resolved.ip);
        throw new Error('Ya tienes demasiados grupos o salas abiertos.');
      }
    }

    return {
      playerId: resolved.playerId,
      isAccount: resolved.isAccount,
      guestToken: resolved.guestToken,
      authenticatedName: resolved.authenticatedName,
      authenticatedSkin: resolved.authenticatedSkin,
      elo: accountStore.getPlayerElo(resolved.playerId, this.mode),
      ip: resolved.ip,
    };
  }

  override onJoin(
    client: Client,
    options: PartyJoinOptions = {},
    auth?: {
      playerId: string;
      isAccount: boolean;
      guestToken?: string;
      authenticatedName?: string;
      authenticatedSkin?: PokemonSkinId;
      elo: number;
      ip: string;
    },
  ): void {
    const safeOpts = options && typeof options === 'object' ? options : {};
    if (this.queueState === 'searching') {
      this.cancelQueue();
    }

    const playerId = auth?.playerId || `guest_${client.sessionId}`;

    // Deduplicate same playerId joining twice in two tabs: evict older session cleanly!
    for (const [oldSid, existing] of this.members.entries()) {
      if (existing.playerId === playerId && oldSid !== client.sessionId) {
        const oldClient = this.clients.find((c) => c.sessionId === oldSid);
        this.members.delete(oldSid);
        oldClient?.send('room_error', { message: 'Tu sesión se abrió en otra pestaña.' });
        oldClient?.leave(4009, 'Duplicate session replaced');
      }
    }

    if (auth?.ip) this.sessionIp.set(client.sessionId, auth.ip);
    if (auth?.guestToken) this.sessionGuestToken.set(client.sessionId, auth.guestToken);
    if (!this.creatorKey) {
      this.creatorKey = playerId;
      this.originalLeaderPlayerId = playerId;
      connectionGuard.registerRoomCreator(this.creatorKey, this.roomId);
      // Guests creating a party default to Casual (avoid instant Ranked error!)
      if (!this.explicitQueueType && !auth?.isAccount) {
        this.queueType = 'casual';
      }
    }
    const isLeader = this.members.size === 0 || !this.members.has(this.leaderSessionId);
    if (isLeader) {
      this.leaderSessionId = client.sessionId;
    }

    const elo = auth?.elo ?? 1000;
    const rawName = sanitizeName(
      auth?.authenticatedName ?? safeOpts.name,
      `Colega ${this.members.size + 1}`,
    );
    const safeName =
      !auth?.isAccount && isReservedDisplayName(rawName)
        ? `Colega ${this.members.size + 1}`
        : rawName;
    const member: PartyMemberInfo = {
      sessionId: client.sessionId,
      playerId,
      name: safeName,
      skinId: sanitizeSkinId(safeOpts.skinId ?? auth?.authenticatedSkin),
      isLeader,
      elo,
      tier: getRankTierForElo(elo),
      pingMs: 0,
    };

    this.members.set(client.sessionId, member);
    roomRegistry.setPartyPlayerCount(this.roomId, this.members.size);
    presenceRegistry.setStatus(
      playerId,
      'in_party',
      `En grupo ${this.mode.toUpperCase()}`,
      { kind: 'party', code: this.partyCode, isPrivate: true },
    );
    this.pushChat(undefined, 'Sistema', `${member.name} se unió al grupo.`, true, client);
    this.broadcastPartyState(client);

    if (this.autoQueueOnFirstJoin && this.members.size === 1) {
      this.autoQueueOnFirstJoin = false;
      this.enqueueParty();
    }
  }

  override onLeave(client: Client): void {
    const ip = this.sessionIp.get(client.sessionId);
    if (ip) {
      connectionGuard.releaseConnection(ip);
      this.sessionIp.delete(client.sessionId);
    }
    this.sessionGuestToken.delete(client.sessionId);
    this.serverPingProbe.delete(client.sessionId);
    this.messageGuard.cleanupSession(client.sessionId);

    const member = this.members.get(client.sessionId);
    if (!member) return;

    this.members.delete(client.sessionId);
    roomRegistry.setPartyPlayerCount(this.roomId, this.members.size);
    presenceRegistry.setStatus(member.playerId, 'online');
    if (this.queueState === 'searching' || this.queueState === 'ready_check') {
      this.cancelQueue(member.playerId);
    }

    if (client.sessionId === this.leaderSessionId) {
      const nextLeader = this.members.values().next().value as PartyMemberInfo | undefined;
      if (nextLeader) {
        nextLeader.isLeader = true;
        this.leaderSessionId = nextLeader.sessionId;
      } else {
        this.leaderSessionId = '';
      }
    }

    this.pushChat(undefined, 'Sistema', `${member.name} salió del grupo.`, true);
    this.broadcastPartyState();
  }

  override onDispose(): void {
    this.disposed = true;
    this.stopStatusPolling();
    if (this.matchedResetTimer) {
      clearTimeout(this.matchedResetTimer);
      this.matchedResetTimer = null;
    }
    this.messageGuard.dispose();
    matchmakerService.removeByEntryId(this.roomId);
    presenceRegistry.revokeInvitesForCode(this.partyCode);
    roomRegistry.releasePartyRoom(this.roomId);
    connectionGuard.releaseRoomCreator(this.creatorKey, this.roomId);
  }

  private refreshMemberElos(): void {
    for (const m of this.members.values()) {
      const elo = accountStore.getPlayerElo(m.playerId, this.mode);
      m.elo = elo;
      m.tier = getRankTierForElo(elo);
    }
  }

  private resetMatchedToIdle(notice?: string): void {
    if (this.matchedResetTimer) {
      clearTimeout(this.matchedResetTimer);
      this.matchedResetTimer = null;
    }
    this.queueState = 'idle';
    this.pendingMatchFound = null;
    this.activeReadyCheck = null;
    void this.unlock();
    if (notice) {
      this.pushChat(undefined, 'Sistema', notice, true);
    }
    this.broadcastPartyState();
  }

  private buildQueueEntry(queueTypeOverride?: OnlineQueueType): QueuedPartyEntry | null {
    const list = Array.from(this.members.values());
    if (list.length === 0) return null;
    this.refreshMemberElos();
    // Anti-boosting party ELO: weight 70% highest member + 30% mean so a 2000+600 duo cannot stomp 1300s!
    let sum = 0;
    let maxElo = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i].elo ?? 1000;
      sum += e;
      if (e > maxElo) maxElo = e;
    }
    const meanElo = sum / list.length;
    const effectiveElo = list.length > 1 ? Math.round(maxElo * 0.7 + meanElo * 0.3) : meanElo;
    const qType = queueTypeOverride ?? this.queueType;

    return {
      entryId: this.roomId,
      mode: this.mode,
      queueType: qType,
      partyRoomId: this.roomId,
      partyCode: this.partyCode,
      members: list,
      avgElo: effectiveElo,
      enqueuedAt: Date.now(),
      skipReadyCheck: this.skipReadyCheck,
      isAlive: () => !this.disposed && this.members.size > 0,
      onReadyCheck: (state, cancelledReason) => {
        if (this.disposed) return;
        if (state) {
          this.stopStatusPolling();
          this.queueState = 'ready_check';
          this.activeReadyCheck = state;
          this.broadcastPartyState();
        } else {
          this.activeReadyCheck = null;
          if (cancelledReason?.includes('prioridad')) {
            this.queueState = 'searching';
            this.startStatusPolling();
            this.pushChat(undefined, 'Sistema', cancelledReason, true);
          } else {
            this.stopStatusPolling();
            this.queueState = 'idle';
            void this.unlock();
            if (cancelledReason) {
              this.pushChat(undefined, 'Sistema', cancelledReason, true);
            }
          }
          this.broadcastPartyState();
        }
      },
      onMatched: (payload: MatchFoundPayload) => {
        if (this.disposed) return;
        this.stopStatusPolling();
        this.queueState = 'matched';
        this.activeReadyCheck = null;
        this.pendingMatchFound = payload;
        this.broadcastPartyState();
        this.broadcast('match_found', payload);
        // Safety valve: if clients fail to migrate into the match room within 15s, unlock party back to idle!
        if (this.matchedResetTimer) clearTimeout(this.matchedResetTimer);
        this.matchedResetTimer = setTimeout(() => {
          this.matchedResetTimer = null;
          if (!this.disposed && this.queueState === 'matched' && this.members.size > 0) {
            this.resetMatchedToIdle('La transición a la partida expiró. Podéis volver a buscar.');
          }
        }, 15_000);
      },
      onQueueRollback: (reason: string) => {
        if (this.disposed) return;
        if (qType === 'casual' && this.queueState === 'idle') {
          this.broadcast('room_error', { message: reason });
          return;
        }
        this.queueState = 'searching';
        this.activeReadyCheck = null;
        this.startStatusPolling();
        this.pushChat(undefined, 'Sistema', reason, true);
        this.broadcastPartyState();
      },
    };
  }

  private enqueueParty(): void {
    const list = Array.from(this.members.values());
    if (list.length === 0) return;

    if (this.queueType === 'ranked' && list.some((m) => !m.playerId.startsWith('acc_'))) {
      this.broadcast('room_error', {
        message: 'La cola Ranked requiere iniciar sesión con cuenta (los invitados solo pueden jugar en Casual).',
      });
      return;
    }

    const entry = this.buildQueueEntry();
    if (!entry) return;

    this.queueState = 'searching';
    this.activeReadyCheck = null;
    void this.lock();
    presenceRegistry.revokeInvitesForCode(this.partyCode);
    this.startStatusPolling();
    this.pushChat(
      undefined,
      'Sistema',
      `Buscando partida ${this.queueType === 'ranked' ? 'RANKED' : 'CASUAL'} ${this.mode.toUpperCase()} para ${list.length} jugador${list.length > 1 ? 'es' : ''}...`,
      true,
    );

    try {
      matchmakerService.enqueue(entry);
    } catch (err) {
      this.stopStatusPolling();
      this.queueState = 'idle';
      void this.unlock();
      this.broadcast('room_error', {
        message: err instanceof Error ? err.message : 'No se pudo entrar en cola.',
      });
    }

    this.broadcastPartyState();
  }

  private cancelQueue(leavingPlayerId?: string): void {
    matchmakerService.removeByEntryId(this.roomId, leavingPlayerId);
    this.stopStatusPolling();
    if (this.queueState === 'searching' || this.queueState === 'ready_check') {
      this.queueState = 'idle';
      this.activeReadyCheck = null;
      void this.unlock();
      this.pushChat(undefined, 'Sistema', 'Búsqueda de partida cancelada.', true);
      this.broadcastPartyState();
    }
  }

  private pushChat(
    senderId: string | undefined,
    senderName: string,
    text: string,
    system: boolean,
    except?: Client,
  ): void {
    const msg: OnlineChatMessage = {
      id: `pchat_${this.chatSeq++}`,
      senderId,
      senderName,
      teamIndex: -1,
      text,
      timestamp: Date.now(),
      system,
    };
    this.chat.push(msg);
    if (this.chat.length > 30) this.chat.shift();
    this.broadcast('chat_msg', msg, except ? { except } : undefined);
  }

  private getPartySnapshot(includeChat: boolean = false, forPlayerId?: string): PartySnapshot {
    const rc = this.activeReadyCheck
      ? matchmakerService.getReadyCheckForEntry(this.roomId, forPlayerId) ?? this.activeReadyCheck
      : null;
    return {
      partyRoomId: this.roomId,
      partyCode: this.partyCode,
      mode: this.mode,
      queueType: this.queueType,
      leaderSessionId: this.leaderSessionId,
      members: Array.from(this.members.values()),
      queueState: this.queueState,
      queueStatus:
        this.queueState === 'searching'
          ? matchmakerService.getStatusForEntry(this.roomId)
          : null,
      readyCheck: rc,
      ...(includeChat ? { chat: [...this.chat] } : {}),
    };
  }

  private broadcastPartyState(except?: Client): void {
    if (this.queueState === 'ready_check') {
      for (const c of this.clients) {
        if (except && c.sessionId === except.sessionId) continue;
        const pid = this.members.get(c.sessionId)?.playerId;
        c.send('party_state', this.getPartySnapshot(false, pid));
      }
      return;
    }
    this.broadcast('party_state', this.getPartySnapshot(false), except ? { except } : undefined);
  }
}
