import { Room } from '@colyseus/sdk';
import {
  MatchFoundPayload,
  OnlineChatMessage,
  OnlineGameMode,
  OnlineQueueType,
  PartyQueueStatus,
  PartySnapshot,
} from '../protocol';
import { saveGuest } from './clientCore';
import type { OnlineClientManager } from '../onlineClient';
import * as httpApi from './httpApi';
import * as matchConn from './matchConnection';

// ==================== PARTY & MATCHMAKING ====================
export async function createParty(
  manager: OnlineClientManager,
  mode: OnlineGameMode,
  autoQueue: boolean = false,
  queueType: OnlineQueueType = 'ranked',
): Promise<void> {
  await httpApi.ensureGuestSessionIfNeeded(manager);
  await manager.leaveAll();
  const room = await manager.getClient().create('party_lobby', {
    mode,
    queueType,
    autoQueue,
    ...manager.buildJoinAuthOptions(),
  });
  bindPartyRoom(manager, room);
}

export async function joinPartyByCode(manager: OnlineClientManager, code: string): Promise<void> {
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) throw new Error('Introduce un código de grupo.');
  await httpApi.ensureGuestSessionIfNeeded(manager);
  const data = await httpApi.apiJson<{ partyRoomId?: string }>(manager, 
    `/api/parties/by-code/${encodeURIComponent(clean)}`,
  );
  if (!data.partyRoomId) {
    throw new Error(`No se encontró el grupo ${clean}.`);
  }
  await joinPartyById(manager, data.partyRoomId);
}

export async function joinPartyById(manager: OnlineClientManager, partyRoomId: string): Promise<void> {
  await httpApi.ensureGuestSessionIfNeeded(manager);
  await manager.leaveAll();
  const room = await manager.getClient().joinById(partyRoomId, manager.buildJoinAuthOptions());
  bindPartyRoom(manager, room);
}

export async function leaveParty(manager: OnlineClientManager): Promise<void> {
  matchConn.stopPingLoop(manager);
  if (manager.partyRoom) {
    const r = manager.partyRoom;
    manager.partyRoom = null;
    try {
      await r.leave(true);
    } catch {
      // ignore
    }
  }
  manager.lifecycle.onPartyState?.(null);
}

export function bindPartyRoom(manager: OnlineClientManager, room: Room): void {
  // Disable Colyseus 15-retry automatic reconnect loop (server uses custom reconnect flow!)
  if (room.reconnection) room.reconnection.enabled = false;
  manager.partyRoom = room;
  matchConn.startPingLoop(manager, room);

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

  room.onMessage<PartySnapshot>('party_state', (snap) => {
    manager.lifecycle.onPartyState?.(snap);
  });

  room.onMessage<PartyQueueStatus>('queue_status', (status) => {
    manager.lifecycle.onQueueStatus?.(status);
  });

  room.onMessage<OnlineChatMessage>('chat_msg', (msg) => {
    manager.lifecycle.onChatMessage?.(msg);
  });

  room.onMessage<{ message: string }>('room_error', (err) => {
    manager.lifecycle.onError?.(err.message);
  });

  room.onMessage<MatchFoundPayload>('match_found', async (payload) => {
    // Join the matched room FIRST before leaving party — if join fails, player stays in their party!
    const partyRef = manager.partyRoom;
    try {
      await matchConn.joinMatchRoomById(manager, 
        payload.roomId,
        {
          teamIndex: payload.teamIndex,
          partyCode: payload.partyCode,
        },
        true,
      );
      if (partyRef && manager.partyRoom === partyRef) {
        manager.partyRoom = null;
        manager.lifecycle.onPartyState?.(null);
        try {
          await partyRef.leave(true);
        } catch {
          // ignore
        }
      }
    } catch (err) {
      try {
        partyRef?.send('match_join_failed');
      } catch {
        // ignore
      }
      manager.lifecycle.onError?.(
        err instanceof Error ? err.message : 'Error al entrar en la partida encontrada.',
      );
    }
  });

  room.onLeave(() => {
    if (manager.partyRoom === room) {
      manager.partyRoom = null;
      matchConn.stopPingLoop(manager);
      manager.lifecycle.onPartyState?.(null);
    }
  });

  // Request initial party state (fixed: check this.partyRoom, not this.matchRoom!)
  setTimeout(() => {
    if (manager.partyRoom === room) {
      room.send('request_state');
    }
  }, 80);
}
