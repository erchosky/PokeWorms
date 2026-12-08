import { getLoadedOnlineClient } from '../../net/onlineRuntime';
import type { OnlineClientManager } from '../../net/onlineClient';
import { OnlineStoreState, StoreSet, StoreGet } from './onlineStoreTypes';

/** Friends, invites and leaderboard. */
export function createSocialActions(
  set: StoreSet,
  get: StoreGet,
  ensureClient: () => Promise<OnlineClientManager>,
): Pick<OnlineStoreState, 'refreshFriends' | 'sendFriendRequest' | 'respondFriendRequest' | 'removeFriend' | 'inviteFriendToCurrent' | 'acceptInvite' | 'dismissInvite' | 'setLeaderboardMode' | 'refreshLeaderboard'> {
  return {
    refreshFriends: async () => {
      const client = getLoadedOnlineClient();
      if (!client || !client.getAuthToken()) return;
      try {
        const overview = await client.fetchFriends();
        set({ friendsOverview: overview });
      } catch {
        // ignore
      }
    },

    sendFriendRequest: async (target) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.sendFriendRequest(target);
        const msg =
          res.message ??
          (res.autoAccepted
            ? `¡${res.targetName} y tú ya sois amigos!`
            : `Solicitud enviada.`);
        set({ busy: false, notice: msg });
        get().pushToast('success', msg);
        await get().refreshFriends();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo enviar la solicitud.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    respondFriendRequest: async (fromUserId, accept) => {
      set({ busy: true, error: null });
      try {
        const client = await ensureClient();
        await client.respondFriendRequest(fromUserId, accept);
        const msg = accept ? '¡Nuevo amigo añadido!' : 'Solicitud rechazada.';
        set({ busy: false, notice: msg });
        get().pushToast('success', msg);
        await get().refreshFriends();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error procesando solicitud.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    removeFriend: async (friendId) => {
      try {
        const client = await ensureClient();
        await client.removeFriend(friendId);
        await get().refreshFriends();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo eliminar al amigo.';
        set({ error: msg });
        get().pushToast('error', msg);
      }
    },

    inviteFriendToCurrent: async (friendId) => {
      const { party, lobby } = get();
      try {
        const client = await ensureClient();
        if (party) {
          await client.inviteFriend(friendId, 'party', party.partyCode, party.mode);
          get().pushToast('success', `Invitación al grupo ${party.partyCode} enviada.`);
        } else if (lobby) {
          await client.inviteFriend(
            friendId,
            'room',
            lobby.roomCode,
            lobby.settings.mode,
          );
          get().pushToast('success', `Invitación a la sala ${lobby.roomCode} enviada.`);
        }
      } catch (err) {
        get().pushToast(
          'error',
          err instanceof Error ? err.message : 'No se pudo enviar la invitación.',
        );
      }
    },

    acceptInvite: async (invite) => {
      try {
        const client = await ensureClient();
        await client.dismissInvite(invite.id);
      } catch {
        // ignore
      }
      if (invite.kind === 'party') {
        await get().joinPartyByCode(invite.code);
      } else {
        await get().joinRoomByCode(invite.code);
      }
      await get().refreshFriends();
    },

    dismissInvite: async (inviteId) => {
      try {
        const client = await ensureClient();
        await client.dismissInvite(inviteId);
        await get().refreshFriends();
      } catch {
        // ignore
      }
    },

    setLeaderboardMode: (mode) => {
      set({ leaderboardMode: mode });
      void get().refreshLeaderboard(mode);
    },

    refreshLeaderboard: async (mode) => {
      const targetMode = mode ?? get().leaderboardMode;
      try {
        const client = await ensureClient();
        const entries = await client.fetchLeaderboard(targetMode);
        set({ leaderboard: entries, leaderboardMode: targetMode });
      } catch {
        // ignore
      }
    },
  };
}
