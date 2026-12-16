import { Room } from '@colyseus/sdk';
import {
  LobbySnapshot,
  MapPingPayload,
  MatchInitPayload,
  MatchRankingDelta,
  OnlineChatMessage,
  OnlineRoomMode,
  OnlineRoomPrivacy,
  OnlineTeamIndex,
  TerrainCarveOp,
  WireStateSync,
} from '../protocol';
import { saveGuest, clearSavedGuest } from './clientCore';
import type { OnlineClientManager } from '../onlineClient';
import * as httpApi from './httpApi';
import * as partyConn from './partyConnection';

// ==================== MATCH ROOMS (PRIVATE / PUBLIC / RECONNECT) ====================
/** Applies a server terrain op now, or queues it until the match view mounts its handlers. */
function deliverTerrainOp(manager: OnlineClientManager, op: TerrainCarveOp, version?: number): void {
  if (manager.handlersMounted && manager.matchHandlers.onTerrainOp) {
    manager.matchHandlers.onTerrainOp(op, version);
  } else {
    manager.pendingTerrainOps.push({ op, version });
  }
}

/** Applies one server state frame: its terrain ops and engine events first, then the state itself. */
export function deliverStateSync(manager: OnlineClientManager, sync: WireStateSync): void {
  if ('d' in sync && sync.d === 1) {
    if (Array.isArray(sync.cv)) {
      // The server bumps its terrain version once per op, so `tv` is the version after the LAST
      // op. Tag each op with its own resulting version: stamping `tv` on every op pushed the
      // client ahead by (ops - 1) per frame, which hid real gaps from the resync check and made
      // reconnects ask for the carve history from the wrong version (ghost or missing terrain).
      const last = sync.cv.length - 1;
      for (let i = 0; i <= last; i++) {
        deliverTerrainOp(manager, sync.cv[i], typeof sync.tv === 'number' ? sync.tv - (last - i) : undefined);
      }
    }
    if (Array.isArray(sync.ev)) {
      for (let i = 0; i < sync.ev.length; i++) {
        manager.matchHandlers.onEngineEvent?.(sync.ev[i]);
      }
    }
  }
  manager.stateSyncsSinceInit++;
  manager.matchHandlers.onStateSync?.(sync);
}

export function clearReconnectTimer(manager: OnlineClientManager): void {
  if (manager.reconnectTimer !== null) {
    window.clearTimeout(manager.reconnectTimer);
    manager.reconnectTimer = null;
  }
  manager.reconnectAttempt = 0;
  manager.lifecycle.onReconnectingChange?.(false);
}

export async function createMatchRoom(
  manager: OnlineClientManager,
  mode: OnlineRoomMode,
  privacy: OnlineRoomPrivacy,
  fillWithBots: boolean = true,
): Promise<void> {
  await httpApi.ensureGuestSessionIfNeeded(manager);
  await manager.leaveAll();
  manager.manualLeave = false;
  manager.sessionReplaced = false;
  const room = await manager.getClient().create('poke_match', {
    mode,
    privacy,
    fillWithBots,
    ...manager.buildJoinAuthOptions(),
  });
  bindMatchRoom(manager, room);
}

export async function joinMatchRoomByCode(manager: OnlineClientManager, code: string): Promise<void> {
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) throw new Error('Introduce un código de sala.');
  await httpApi.ensureGuestSessionIfNeeded(manager);
  const data = await httpApi.apiJson<{ roomId?: string }>(manager,
    `/api/rooms/by-code/${encodeURIComponent(clean)}`,
  );
  if (!data.roomId) {
    throw new Error(`No existe ninguna sala con código ${clean}.`);
  }
  await joinMatchRoomById(manager, data.roomId);
}

export async function joinMatchRoomById(
  manager: OnlineClientManager,
  roomId: string,
  extra?: { teamIndex?: OnlineTeamIndex; partyCode?: string; spectate?: boolean },
  preservePartyOnFailure: boolean = false,
): Promise<void> {
  await httpApi.ensureGuestSessionIfNeeded(manager);
  if (!preservePartyOnFailure) {
    await manager.leaveAll();
  } else if (manager.matchRoom) {
    await leaveMatchRoom(manager);
  }
  manager.manualLeave = false;
  manager.sessionReplaced = false;
  manager.lastMatchWasSpectator = Boolean(extra?.spectate);
  const room = await manager.getClient().joinById(roomId, {
    ...manager.buildJoinAuthOptions(),
    teamIndex: extra?.teamIndex,
    partyCode: extra?.partyCode,
    spectate: extra?.spectate,
  });
  bindMatchRoom(manager, room);
}

export async function spectateMatchRoomByCode(manager: OnlineClientManager, code: string): Promise<void> {
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) throw new Error('Introduce un código de sala.');
  await httpApi.ensureGuestSessionIfNeeded(manager);
  const data = await httpApi.apiJson<{ roomId?: string }>(manager,
    `/api/rooms/by-code/${encodeURIComponent(clean)}`,
  );
  if (!data.roomId) {
    throw new Error(`No existe ninguna sala con código ${clean}.`);
  }
  await manager.spectateMatchRoomById(data.roomId);
}

export function scheduleSilentReconnect(manager: OnlineClientManager, roomId: string): void {
  // 10 attempts (~48s total) so switching WiFi -> 4G has plenty of time to reconnect!
  const delays = [800, 1500, 2500, 4000, 5000, 6000, 6000, 7000, 7000, 8000];
  if (manager.reconnectAttempt >= delays.length) {
    manager.lifecycle.onReconnectingChange?.(false);
    manager.lifecycle.onLobbyState?.(null);
    manager.lifecycle.onDisconnected?.(
      manager.lastMatchWasSpectator
        ? 'Se perdió la conexión como espectador.'
        : 'No se pudo reconectar automáticamente. La CPU cubre tu turno; puedes reconectar desde el Hub.',
    );
    return;
  }

  const delay = delays[manager.reconnectAttempt++];
  manager.lifecycle.onReconnectingChange?.(true);
  manager.reconnectTimer = window.setTimeout(async () => {
    manager.reconnectTimer = null;
    if (manager.manualLeave || manager.sessionReplaced) {
      manager.lifecycle.onReconnectingChange?.(false);
      return;
    }
    try {
      const room = await manager.getClient().joinById(roomId, {
        ...manager.buildJoinAuthOptions(),
        ...(manager.lastMatchWasSpectator ? { spectate: true } : {}),
      });
      clearReconnectTimer(manager);
      bindMatchRoom(manager, room);
      manager.lifecycle.onNotice?.(
        manager.lastMatchWasSpectator
          ? '¡Reconectado en modo espectador!'
          : '¡Reconectado al combate automáticamente!',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/Versión incompatible/i.test(msg)) {
        clearReconnectTimer(manager);
        manager.lifecycle.onDisconnected?.(
          'El servidor se ha actualizado. Recarga la página para continuar.',
        );
        return;
      }
      if (/invitado|revocado|expirado/i.test(msg)) {
        manager.guestSession = null;
        clearSavedGuest();
      }
      scheduleSilentReconnect(manager, roomId);
    }
  }, delay);
}

export async function leaveMatchRoom(manager: OnlineClientManager): Promise<void> {
  manager.manualLeave = true;
  manager.lastMatchRoomId = null;
  manager.lastMatchInProgress = false;
  manager.pendingTerrainOps = [];
  manager.statePlayout.reset();
  manager.stateSyncsSinceInit = 0;
  if (manager.aimFlushTimer !== null) {
    window.clearTimeout(manager.aimFlushTimer);
    manager.aimFlushTimer = null;
  }
  manager.pendingAim = null;
  clearReconnectTimer(manager);
  stopPingLoop(manager);
  if (manager.matchRoom) {
    const r = manager.matchRoom;
    manager.matchRoom = null;
    try {
      await r.leave(true);
    } catch {
      // ignore
    }
  }
  manager.lifecycle.onLobbyState?.(null);
}

export function bindMatchRoom(manager: OnlineClientManager, room: Room): void {
  // CRITICAL FIX: Disable Colyseus 15-retry automatic reconnect loop (which stalls ~56s because
  // server uses custom rejoin via joinById!) so our fast 1s silent reconnect triggers immediately!
  if (room.reconnection) room.reconnection.enabled = false;
  manager.statePlayout.reset();
  manager.matchRoom = room;
  manager.lastMatchRoomId = room.roomId;
  startPingLoop(manager, room);

  bindSessionChannels(manager, room);

  room.onMessage<Record<string, number>>('pings_update', (pings) => {
    manager.lastPingsMap = pings ?? {};
    manager.lifecycle.onPingsUpdate?.(manager.lastPingsMap, manager.myPingMs);
  });

  room.onMessage<LobbySnapshot>('lobby_state', (snap) => {
    manager.lastMatchInProgress = snap.phase === 'playing';
    manager.lifecycle.onLobbyState?.(snap);
  });

  room.onMessage<MatchInitPayload>('match_init', (payload) => {
    // Everything older than this (re)init is applied first, then timing restarts from scratch
    manager.statePlayout.reset();
    // This full state supersedes every frame received before it
    manager.stateSyncsSinceInit = 0;
    manager.lastMatchInProgress = true;
    manager.pendingTerrainOps = [];
    manager.lifecycle.onMatchStarted?.(payload);
    manager.matchHandlers.onMatchInit?.(payload);
  });

  room.onMessage<WireStateSync>('state_sync', (sync) => {
    if (!sync || typeof sync !== 'object') return;
    // Held briefly by the playout buffer so jittery packets reach the engine at an even cadence
    const tick = 'd' in sync && sync.d === 1 ? sync.tk : (sync as { tick?: number }).tick;
    if (typeof tick === 'number' && Number.isFinite(tick)) {
      manager.statePlayout.push(sync, tick);
    } else {
      manager.statePlayout.flush();
      deliverStateSync(manager, sync);
    }
  });

  room.onMessage<MapPingPayload>('map_ping', (ping) => {
    manager.matchHandlers.onMapPing?.({ ...ping, receivedAt: Date.now() });
  });

  room.onMessage<MatchRankingDelta[]>('ranking_update', (deltas) => {
    manager.lifecycle.onRankingUpdate?.(deltas);
  });

  room.onMessage<OnlineChatMessage>('chat_msg', (msg) => {
    manager.lifecycle.onChatMessage?.(msg);
  });

  room.onMessage<{ message: string }>('room_error', (err) => {
    manager.lifecycle.onError?.(err.message);
  });

  room.onMessage<{ message: string }>('session_replaced', (msg) => {
    manager.sessionReplaced = true;
    manager.manualLeave = true;
    clearReconnectTimer(manager);
    manager.lifecycle.onSessionReplaced?.(
      msg?.message || 'Tu sesión fue abierta en otra pestaña.',
    );
  });

  room.onMessage<{ partyRoomId: string; partyCode: string }>(
    'stay_party_created',
    async (data) => {
      if (!data?.partyRoomId) return;
      try {
        await partyConn.joinPartyById(manager, data.partyRoomId);
        manager.lifecycle.onNotice?.(`¡Volvéis a hacer grupo! Código: ${data.partyCode}`);
      } catch {
        manager.lifecycle.onError?.('No se pudo unir al nuevo grupo.');
      }
    },
  );

  room.onLeave((code) => {
    if (manager.matchRoom === room) {
      manager.matchRoom = null;
      stopPingLoop(manager);
      // Close codes 4008 (spam kick) and 4009 (host kick): NEVER auto-reconnect or claim CPU covers turn!
      if (code === 4008 || code === 4009) {
        manager.manualLeave = true;
        manager.lastMatchRoomId = null;
        manager.lastMatchInProgress = false;
        clearReconnectTimer(manager);
        manager.lifecycle.onLobbyState?.(null);
        manager.lifecycle.onDisconnected?.(
          code === 4008
            ? 'Has sido expulsado de la sala por exceso de mensajes (spam).'
            : 'Has sido expulsado de la sala por el anfitrión.',
        );
        return;
      }
      const shouldSilentReconnect =
        !manager.manualLeave &&
        !manager.sessionReplaced &&
        manager.lastMatchInProgress &&
        Boolean(manager.lastMatchRoomId);
      if (shouldSilentReconnect && manager.lastMatchRoomId) {
        scheduleSilentReconnect(manager, manager.lastMatchRoomId);
        return;
      }
      manager.lifecycle.onLobbyState?.(null);
      if (!manager.manualLeave && !manager.sessionReplaced) {
        manager.lifecycle.onDisconnected?.(
          'Conexión perdida. La CPU cubrirá tu turno hasta que reconectes.',
        );
      }
    }
  });

  // Request initial state once after binding handlers
  setTimeout(() => {
    if (manager.matchRoom === room) {
      room.send('request_state', { includeChat: true });
    }
  }, 60);
}

// ==================== PING / LATENCY LOOP ====================
/** Monotonic clock for RTT probes (Date.now() can jump with NTP / system clock changes). */
function pingClock(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Handlers every party and match room shares: the guest identity the server assigns, and the
 * latency probe (echo the server's probe, then measure our own round trip).
 */
export function bindSessionChannels(manager: OnlineClientManager, room: Room): void {
  room.onMessage<{ playerId?: string; guestToken?: string }>('session_identity', (id) => {
    if (id?.playerId && id?.guestToken && !manager.authToken) {
      manager.guestSession = { playerId: id.playerId, guestToken: id.guestToken };
      saveGuest(id.playerId, id.guestToken);
    }
  });

  room.onMessage<{ t: number; probe?: number }>('pong', (d) => {
    if (typeof d?.probe === 'number') {
      try {
        room.send('ping_ack', { probe: d.probe });
      } catch {
        // ignore
      }
    }
    if (typeof d?.t === 'number') {
      const rtt = Math.max(0, Math.min(999, Math.round(pingClock() - d.t)));
      // Median of the last 3 probes: one late packet (Wi-Fi power save, a busy frame) no longer
      // flips the indicator to red, while a real latency rise shows within two probes.
      const recent = manager.recentPingSamples;
      recent.push(rtt);
      if (recent.length > 3) recent.shift();
      const sorted = [...recent].sort((a, b) => a - b);
      manager.myPingMs = sorted[Math.floor(sorted.length / 2)];
      manager.lifecycle.onPingsUpdate?.(manager.lastPingsMap, manager.myPingMs);
    }
  });
}

export function startPingLoop(manager: OnlineClientManager, room: Room): void {
  stopPingLoop(manager);
  manager.recentPingSamples = [];
  const sendPing = () => {
    try {
      room.send('ping', { t: pingClock(), lastRttMs: manager.myPingMs });
    } catch {
      // ignore
    }
  };
  sendPing();
  manager.pingIntervalId = window.setInterval(sendPing, 2000);
}

export function stopPingLoop(manager: OnlineClientManager): void {
  if (manager.pingIntervalId !== null) {
    window.clearInterval(manager.pingIntervalId);
    manager.pingIntervalId = null;
  }
}
