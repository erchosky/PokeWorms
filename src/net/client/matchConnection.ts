import { Room } from '@colyseus/sdk';
import {
  LobbySnapshot,
  MapPingPayload,
  MatchInitPayload,
  MatchRankingDelta,
  OnlineChatMessage,
  OnlineGameMode,
  OnlineRoomPrivacy,
  OnlineTeamSide,
  ServerEngineEventPayload,
  WireStateSync,
} from '../protocol';
import { saveGuest, clearSavedGuest } from './clientCore';
import type { OnlineClientManager } from '../onlineClient';
import * as httpApi from './httpApi';
import * as partyConn from './partyConnection';

// ==================== MATCH ROOMS (PRIVATE / PUBLIC / RECONNECT) ====================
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
  mode: OnlineGameMode,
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
  extra?: { teamIndex?: OnlineTeamSide; partyCode?: string; spectate?: boolean },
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
  manager.matchRoom = room;
  manager.lastMatchRoomId = room.roomId;
  startPingLoop(manager, room);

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
      manager.myPingMs = Math.max(0, Math.min(999, Math.round(Date.now() - d.t)));
      manager.lifecycle.onPingsUpdate?.(manager.lastPingsMap, manager.myPingMs);
    }
  });

  room.onMessage<Record<string, number>>('pings_update', (pings) => {
    manager.lastPingsMap = pings ?? {};
    manager.lifecycle.onPingsUpdate?.(manager.lastPingsMap, manager.myPingMs);
  });

  room.onMessage<LobbySnapshot>('lobby_state', (snap) => {
    manager.lastMatchInProgress = snap.phase === 'playing';
    manager.lifecycle.onLobbyState?.(snap);
  });

  room.onMessage<MatchInitPayload>('match_init', (payload) => {
    manager.lastMatchInProgress = true;
    manager.pendingTerrainOps = [];
    manager.lifecycle.onMatchStarted?.(payload);
    manager.matchHandlers.onMatchInit?.(payload);
  });

  room.onMessage<WireStateSync>('state_sync', (sync) => {
    // Unpack bundled terrain carves & engine events in the SAME frame as state delta!
    if ('d' in sync && sync.d === 1) {
      if (Array.isArray(sync.cv)) {
        for (let i = 0; i < sync.cv.length; i++) {
          const op = sync.cv[i];
          if (manager.handlersMounted && manager.matchHandlers.onTerrainOp) {
            manager.matchHandlers.onTerrainOp(op, sync.tv);
          } else if (op.kind === 'circle' && manager.handlersMounted && manager.matchHandlers.onTerrainCarved) {
            manager.matchHandlers.onTerrainCarved(op.cx, op.cy, op.radius, sync.tv);
          } else if (op.kind === 'beam' && manager.handlersMounted && manager.matchHandlers.onTerrainBeamCarved) {
            manager.matchHandlers.onTerrainBeamCarved(
              op.x0,
              op.y0,
              op.x1,
              op.y1,
              op.radius,
              sync.tv,
            );
          } else {
            manager.pendingTerrainOps.push(op);
          }
        }
      }
      if (Array.isArray(sync.ev)) {
        for (let i = 0; i < sync.ev.length; i++) {
          manager.matchHandlers.onEngineEvent?.(sync.ev[i]);
        }
      }
    }
    manager.matchHandlers.onStateSync?.(sync);
  });

  // Batched engine events (1 WS frame per tick) + backwards-compatible single event handler
  room.onMessage<ServerEngineEventPayload[]>('engine_events', (events) => {
    if (!Array.isArray(events)) return;
    for (let i = 0; i < events.length; i++) {
      manager.matchHandlers.onEngineEvent?.(events[i]);
    }
  });

  room.onMessage<ServerEngineEventPayload>('engine_event', (ev) => {
    manager.matchHandlers.onEngineEvent?.(ev);
  });

  room.onMessage<{ cx: number; cy: number; radius: number; v?: number }>(
    'terrain_carved',
    (d) => {
      if (manager.handlersMounted && manager.matchHandlers.onTerrainCarved) {
        manager.matchHandlers.onTerrainCarved(d.cx, d.cy, d.radius, d.v);
      } else {
        manager.pendingTerrainOps.push({ kind: 'circle', cx: d.cx, cy: d.cy, radius: d.radius });
      }
    },
  );

  room.onMessage<{ x0: number; y0: number; x1: number; y1: number; radius: number; v?: number }>(
    'terrain_beam_carved',
    (d) => {
      if (manager.handlersMounted && manager.matchHandlers.onTerrainBeamCarved) {
        manager.matchHandlers.onTerrainBeamCarved(d.x0, d.y0, d.x1, d.y1, d.radius, d.v);
      } else {
        manager.pendingTerrainOps.push({
          kind: 'beam',
          x0: d.x0,
          y0: d.y0,
          x1: d.x1,
          y1: d.y1,
          radius: d.radius,
        });
      }
    },
  );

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
export function startPingLoop(manager: OnlineClientManager, room: Room): void {
  stopPingLoop(manager);
  const sendPing = () => {
    try {
      room.send('ping', { t: Date.now(), lastRttMs: manager.myPingMs });
    } catch {
      // ignore
    }
  };
  sendPing();
  manager.pingIntervalId = window.setInterval(sendPing, 3000);
}

export function stopPingLoop(manager: OnlineClientManager): void {
  if (manager.pingIntervalId !== null) {
    window.clearInterval(manager.pingIntervalId);
    manager.pingIntervalId = null;
  }
}
