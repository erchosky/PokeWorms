import type { OnlineClientManager } from './onlineClient';

let loadedClient: OnlineClientManager | null = null;
let loadingPromise: Promise<OnlineClientManager> | null = null;

/**
 * Lazy-loads `@colyseus/sdk` + `onlineClient` on demand so offline gameplay
 * never pays the ~70 KB compressed Colyseus bundle cost on initial load!
 */
export async function getOnlineClient(): Promise<OnlineClientManager> {
  if (loadedClient) return loadedClient;
  if (!loadingPromise) {
    loadingPromise = import('./onlineClient').then((mod) => {
      loadedClient = mod.onlineClient;
      return mod.onlineClient;
    });
  }
  return loadingPromise;
}

export function getLoadedOnlineClient(): OnlineClientManager | null {
  return loadedClient;
}
