import type { OnlineClientManager } from '../../net/onlineClient';
import type { AccountPublicProfile } from '../../net/protocol';
import { OnlineStoreState, StoreSet, StoreGet, EMPTY_FRIENDS } from './onlineStoreTypes';

/** Store fields that follow the signed-in account. */
function signedInState(account: AccountPublicProfile): Partial<OnlineStoreState> {
  return {
    account,
    playerId: account.id,
    playerName: account.displayName,
    playerSkinId: account.skinId,
  };
}

/** Back to the local guest profile: drops account data and any party, lobby or match. */
function signedOutState(client: OnlineClientManager): Partial<OnlineStoreState> {
  const guest = client.getProfile();
  return {
    account: null,
    playerId: client.playerId,
    playerName: guest.name,
    playerSkinId: guest.skinId,
    recentMatches: [],
    friendsOverview: EMPTY_FRIENDS,
    activeMatchReconnect: null,
    party: null,
    lobby: null,
    inOnlineMatch: false,
  };
}

/** Account lifecycle: hydrate, register, login/logout, recovery codes, deletion, password. */
export function createAccountActions(
  set: StoreSet,
  get: StoreGet,
  ensureClient: () => Promise<OnlineClientManager>,
): Pick<OnlineStoreState, 'hydrateAccount' | 'registerAccount' | 'loginAccount' | 'logoutAccount' | 'logoutAllSessions' | 'pendingRecoveryCode' | 'dismissRecoveryCode' | 'recoverAccount' | 'regenerateRecoveryCode' | 'deleteAccount' | 'changePassword'> {
  return {
    hydrateAccount: async () => {
      try {
        const client = await ensureClient();
        const me = await client.fetchMe();
        if (me) {
          set({
            account: me.account,
            playerId: client.playerId,
            playerName: me.account.displayName,
            playerSkinId: me.account.skinId,
            recentMatches: me.recentMatches,
            activeMatchReconnect: me.activeMatch,
          });
          await get().refreshFriends();
        } else if (!client.getAuthToken()) {
          set({
            account: null,
            playerId: client.playerId,
            recentMatches: [],
            friendsOverview: EMPTY_FRIENDS,
          });
        }
      } catch {
        // ignore transient network errors
      }
    },

    registerAccount: async (username, password, displayName) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.registerAccount(
          username,
          password,
          displayName,
          get().playerSkinId,
        );
        const msg = `¡Cuenta creada! Tu código de amigo es ${res.account.friendCode}`;
        set({
          busy: false,
          pendingRecoveryCode: res.recoveryCode ?? null,
          ...signedInState(res.account),
          notice: msg,
        });
        get().pushToast('success', msg);
        await get().refreshServerStatus();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error creando cuenta.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    loginAccount: async (username, password) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.loginAccount(username, password);
        const msg = `¡Bienvenido de nuevo, ${res.account.displayName}!`;
        set({
          busy: false,
          ...signedInState(res.account),
          notice: msg,
        });
        get().pushToast('success', msg);
        await get().refreshServerStatus();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error iniciando sesión.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    logoutAccount: async () => {
      const client = await ensureClient();
      await client.leaveAll();
      await client.logoutAccount();
      set({ ...signedOutState(client), notice: 'Sesión cerrada (modo invitado activo).' });
      get().pushToast('info', 'Sesión cerrada.');
    },

    logoutAllSessions: async () => {
      const client = await ensureClient();
      await client.leaveAll();
      await client.logoutAllSessions();
      set({ ...signedOutState(client), notice: 'Se han cerrado todas tus sesiones activas en todos los dispositivos.' });
      get().pushToast('info', 'Todas las sesiones fueron cerradas.');
    },

    pendingRecoveryCode: null,
    dismissRecoveryCode: () => set({ pendingRecoveryCode: null }),

    recoverAccount: async (username, recoveryCode, newPassword) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.recoverAccount(username, recoveryCode, newPassword);
        const msg = `Contraseña restablecida. ¡Bienvenido de nuevo, ${res.account.displayName}!`;
        set({
          busy: false,
          pendingRecoveryCode: res.recoveryCode ?? null,
          ...signedInState(res.account),
          notice: msg,
        });
        get().pushToast('success', msg);
        await get().refreshServerStatus();
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo recuperar la cuenta.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
        return false;
      }
    },

    regenerateRecoveryCode: async (password) => {
      set({ busy: true, error: null });
      try {
        const client = await ensureClient();
        const code = await client.regenerateRecoveryCode(password);
        set({ busy: false, pendingRecoveryCode: code });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo generar el código.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
        return false;
      }
    },

    deleteAccount: async (password) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        await client.leaveAll();
        await client.deleteAccount(password);
        set({
          busy: false,
          ...signedOutState(client),
          notice: 'Tu cuenta y todos tus datos asociados han sido eliminados permanentemente.',
        });
        get().pushToast('info', 'Cuenta eliminada permanentemente.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo eliminar la cuenta.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    changePassword: async (currentPassword, newPassword) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.changePassword(currentPassword, newPassword);
        const msg =
          '¡Contraseña actualizada! Se han cerrado tus demás sesiones por seguridad.';
        set({ busy: false, account: res.account, notice: msg });
        get().pushToast('success', msg);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },
  };
}
