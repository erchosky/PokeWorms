import { applyProgressEpoch, clearDeviceProgress, PROGRESS_RESET_NOTICE_KEY } from '../data/progressReset';
import type { ServerHealthInfo } from './protocol';
import { getCanonicalServerUrl } from './onlineStorage';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';

/**
 * On start, asks the server whether every account was wiped since this device last checked; if so
 * the local progress is cleared and the game reloads from the menu (never in the middle of a
 * match). Offline or on an old server nothing happens.
 */
export function startProgressEpochCheck(): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  showResetNotice();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeout = window.setTimeout(() => controller?.abort(), 6000);
  fetch(`${getCanonicalServerUrl().replace(/\/$/, '')}/api/health`, {
    cache: 'no-store',
    signal: controller?.signal,
  })
    .then((res) => (res.ok ? (res.json() as Promise<ServerHealthInfo>) : null))
    .then((health) => {
      if (applyProgressEpoch(health?.progressEpoch, window.localStorage, window.sessionStorage)) reloadFromMenu();
    })
    .catch(() => undefined)
    .finally(() => window.clearTimeout(timeout));
}

function reloadFromMenu() {
  const reload = () => {
    // A match that was running may have saved its in-memory profile again: clear once more
    clearDeviceProgress(window.localStorage, window.sessionStorage);
    window.location.reload();
  };
  if (useGameStore.getState().screen === 'menu') {
    reload();
    return;
  }
  const unsub = useGameStore.subscribe((s) => {
    if (s.screen !== 'menu') return;
    unsub();
    reload();
  });
}

function showResetNotice() {
  try {
    if (window.localStorage.getItem(PROGRESS_RESET_NOTICE_KEY) !== '1') return;
    window.localStorage.removeItem(PROGRESS_RESET_NOTICE_KEY);
  } catch {
    return;
  }
  // After the loading screen, so the menu is there to read it on
  window.setTimeout(() => {
    const en = useGameStore.getState().language === 'en';
    useOnlineStore
      .getState()
      .pushToast(
        'info',
        en
          ? 'Fresh start: every account and all progress were reset so everyone begins equal. Your settings are kept.'
          : 'Nuevo comienzo: se han reiniciado todas las cuentas y el progreso para que todos empecemos igual. Tus ajustes se mantienen.',
      );
  }, 1200);
}
