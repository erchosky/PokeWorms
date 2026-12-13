import { getLoadedOnlineClient } from '../../net/onlineRuntime';
import type { OnlineClientManager } from '../../net/onlineClient';
import { OnlineStoreState, StoreSet, StoreGet } from './onlineStoreTypes';

/** Reconnects, quick match, parties and joining/spectating rooms. */
export function createMatchmakingActions(
  set: StoreSet,
  get: StoreGet,
  ensureClient: () => Promise<OnlineClientManager>,
): Pick<OnlineStoreState, 'checkActiveMatch' | 'reconnectToActiveMatch' | 'quickMatch' | 'createParty' | 'joinPartyByCode' | 'setPartyMode' | 'setPartyQueueType' | 'startPartyQueue' | 'cancelPartyQueue' | 'acceptReadyCheck' | 'declineReadyCheck' | 'launchPartyWithBots' | 'kickPartyMember' | 'leaveParty' | 'createRoom' | 'joinRoomByCode' | 'joinByCode' | 'joinRoomById' | 'spectateRoomByCode' | 'spectateRoomById'> {
  return {
    checkActiveMatch: async () => {
      if (get().inOnlineMatch) return;
      try {
        const client = await ensureClient();
        const active = await client.fetchActiveMatch();
        set({ activeMatchReconnect: active, playerId: client.playerId });
      } catch {
        // ignore
      }
    },

    reconnectToActiveMatch: async () => {
      const active = get().activeMatchReconnect;
      if (!active) return;
      set({ busy: true, error: null });
      try {
        const client = await ensureClient();
        await client.joinMatchRoomById(active.roomId);
        set({ busy: false, activeMatchReconnect: null, playerId: client.playerId });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'La partida ya terminó o no está disponible.';
        set({ busy: false, activeMatchReconnect: null, error: msg });
        get().pushToast('error', msg);
      }
    },

    quickMatch: async (mode, queueType) => {
      const qt = queueType ?? get().queueType;
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.quickMatch(mode, qt);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo conectar al servidor Colyseus.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    createParty: async (mode, queueType) => {
      const qt = queueType ?? get().queueType;
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.createParty(mode, false, qt);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo crear el grupo.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    joinPartyByCode: async (code) => {
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.joinPartyByCode(code);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo unir al grupo.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    setPartyMode: (mode) => getLoadedOnlineClient()?.setPartyMode(mode),
    setPartyQueueType: (qt) => {
      set({ queueType: qt });
      getLoadedOnlineClient()?.setPartyQueueType(qt);
    },
    startPartyQueue: () => getLoadedOnlineClient()?.startPartyQueue(),
    cancelPartyQueue: () => getLoadedOnlineClient()?.cancelPartyQueue(),
    acceptReadyCheck: () => getLoadedOnlineClient()?.acceptReadyCheck(),
    declineReadyCheck: () => getLoadedOnlineClient()?.declineReadyCheck(),
    launchPartyWithBots: () => getLoadedOnlineClient()?.launchPartyWithBots(),
    kickPartyMember: (targetPlayerId) =>
      getLoadedOnlineClient()?.kickPartyMember(targetPlayerId),

    leaveParty: async () => {
      await getLoadedOnlineClient()?.leaveParty();
      set({ party: null, partyChatMessages: [] });
    },

    createRoom: async (mode, privacy) => {
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        // Custom rooms start as a pure free-for-all between friends (CPU team is opt-in)
        await client.createMatchRoom(mode, privacy, mode !== 'custom');
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo crear la sala.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    joinRoomByCode: async (code) => {
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.joinMatchRoomByCode(code);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo entrar en la sala.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    joinByCode: async (rawCode) => {
      const code = normalizeJoinCode(rawCode);
      if (!code) {
        get().pushToast('error', 'Introduce un código de sala o de grupo válido.');
        return;
      }
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        try {
          await client.joinMatchRoomByCode(code);
        } catch (err) {
          // 404 = no match room with that code: it may be a party code instead.
          if ((err as { status?: number } | null)?.status !== 404) throw err;
          try {
            await client.joinPartyByCode(code);
          } catch (partyErr) {
            if ((partyErr as { status?: number } | null)?.status === 404) {
              throw new Error(`No existe ninguna sala ni grupo con el código ${code}.`, {
                cause: partyErr,
              });
            }
            throw partyErr;
          }
        }
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo entrar con ese código.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    joinRoomById: async (roomId) => {
      set({ busy: true, error: null, chatMessages: [], isSpectating: false });
      try {
        const client = await ensureClient();
        await client.joinMatchRoomById(roomId);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo unir a la sala.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    spectateRoomByCode: async (code) => {
      set({ busy: true, error: null, chatMessages: [], isSpectating: true });
      try {
        const client = await ensureClient();
        await client.spectateMatchRoomByCode(code);
        set({ busy: false, playerId: client.playerId, isSpectating: true });
        get().pushToast('info', '👁️ Entraste en modo espectador.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo espectar la sala.';
        set({ busy: false, isSpectating: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    spectateRoomById: async (roomId) => {
      set({ busy: true, error: null, chatMessages: [], isSpectating: true });
      try {
        const client = await ensureClient();
        await client.spectateMatchRoomById(roomId);
        set({ busy: false, playerId: client.playerId, isSpectating: true });
        get().pushToast('info', '👁️ Entraste en modo espectador.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo espectar la sala.';
        set({ busy: false, isSpectating: false, error: msg });
        get().pushToast('error', msg);
      }
    },
  };
}

/**
 * Accepts what players actually paste: "PKW·ABC123", "pkw-abc123", " abc 123 ", or a full invite
 * link (?sala=ABC123 / ?grupo=ABC123). Returns the bare code (6 chars, or 5 for older rooms).
 */
export function normalizeJoinCode(raw: string): string {
  const fromLink = /[?&](?:sala|grupo)=([^&#\s]*)/i.exec(raw);
  let source = raw;
  if (fromLink) {
    try {
      source = decodeURIComponent(fromLink[1]);
    } catch {
      return '';
    }
  }
  const clean = source.toUpperCase().replace(/[^A-Z0-9]/g, '');
  // Visible codes are prefixed "PKW·": strip it only when it is clearly a prefix (code is 6 chars).
  const code = clean.length > 6 && clean.startsWith('PKW') ? clean.slice(3) : clean;
  return code.length === 5 || code.length === 6 ? code : '';
}
