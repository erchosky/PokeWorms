import {
  LobbySnapshot,
  MapPingPayload,
  MatchInitPayload,
  MatchRankingDelta,
  OnlineChatMessage,
  PartyQueueStatus,
  PartySnapshot,
  ServerEngineEventPayload,
  TerrainCarveOp,
  WireStateSync,
} from '../protocol';
import {
  AUTH_GLOBAL_TOKEN_STORAGE_KEY,
  AUTH_TAB_TOKEN_STORAGE_KEY,
  isRememberSessionEnabled,
} from '../onlineStorage';

export const TAB_GUEST_ID_KEY = 'pokeworms_tab_guest_id';

export const TAB_GUEST_TOKEN_KEY = 'pokeworms_tab_guest_token';

export const TAB_AUTH_TOKEN_KEY = AUTH_TAB_TOKEN_STORAGE_KEY;

export const GLOBAL_AUTH_TOKEN_KEY = AUTH_GLOBAL_TOKEN_STORAGE_KEY;

export class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface OnlineMatchHandlers {
  onMatchInit?: (payload: MatchInitPayload) => void;
  onStateSync?: (sync: WireStateSync) => void;
  onEngineEvent?: (event: ServerEngineEventPayload) => void;
  onTerrainOp?: (op: TerrainCarveOp, version?: number) => void;
  onTerrainCarved?: (cx: number, cy: number, radius: number, version?: number) => void;
  onTerrainBeamCarved?: (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    version?: number,
  ) => void;
  onMapPing?: (ping: MapPingPayload) => void;
}

export interface OnlineLifecycleHandlers {
  onLobbyState?: (snapshot: LobbySnapshot | null) => void;
  onPartyState?: (snapshot: PartySnapshot | null) => void;
  onQueueStatus?: (status: PartyQueueStatus) => void;
  onChatMessage?: (msg: OnlineChatMessage) => void;
  onRankingUpdate?: (deltas: MatchRankingDelta[]) => void;
  onPingsUpdate?: (pings: Record<string, number>, myPingMs: number) => void;
  onReconnectingChange?: (reconnecting: boolean) => void;
  onSessionReplaced?: (message: string) => void;
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
  onMatchStarted?: (payload: MatchInitPayload) => void;
  onDisconnected?: (reason?: string) => void;
}

export function toWsEndpoint(httpUrl: string): string {
  const clean = httpUrl.trim().replace(/\/+$/, '');
  if (clean.startsWith('ws://') || clean.startsWith('wss://')) return clean;
  if (clean.startsWith('https://')) return `wss://${clean.slice('https://'.length)}`;
  if (clean.startsWith('http://')) return `ws://${clean.slice('http://'.length)}`;
  return `ws://${clean}`;
}

export function toHttpEndpoint(url: string): string {
  const clean = url.trim().replace(/\/+$/, '');
  if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
  if (clean.startsWith('wss://')) return `https://${clean.slice('wss://'.length)}`;
  if (clean.startsWith('ws://')) return `http://${clean.slice('ws://'.length)}`;
  return `http://${clean}`;
}

export function loadSavedGuest(): { playerId: string; guestToken: string } | null {
  try {
    // Strictly per-tab sessionStorage so opening a second tab (e.g. to spectate) never kicks your main tab!
    const playerId = window.sessionStorage.getItem(TAB_GUEST_ID_KEY);
    const guestToken = window.sessionStorage.getItem(TAB_GUEST_TOKEN_KEY);
    if (playerId && guestToken) {
      return { playerId, guestToken };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveGuest(playerId: string, guestToken: string): void {
  try {
    window.sessionStorage.setItem(TAB_GUEST_ID_KEY, playerId);
    window.sessionStorage.setItem(TAB_GUEST_TOKEN_KEY, guestToken);
  } catch {
    // ignore
  }
}

export function clearSavedGuest(): void {
  try {
    window.sessionStorage.removeItem(TAB_GUEST_ID_KEY);
    window.sessionStorage.removeItem(TAB_GUEST_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function loadSavedAuthToken(): string | null {
  try {
    const tabToken = window.sessionStorage.getItem(TAB_AUTH_TOKEN_KEY);
    if (tabToken) return tabToken;
    const globalToken = isRememberSessionEnabled() ? window.localStorage.getItem(GLOBAL_AUTH_TOKEN_KEY) : null;
    if (globalToken) {
      window.sessionStorage.setItem(TAB_AUTH_TOKEN_KEY, globalToken);
      return globalToken;
    }
  } catch {
    // ignore
  }
  return null;
}

export function persistAuthToken(token: string | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(TAB_AUTH_TOKEN_KEY, token);
      if (isRememberSessionEnabled()) {
        window.localStorage.setItem(GLOBAL_AUTH_TOKEN_KEY, token);
      } else {
        window.localStorage.removeItem(GLOBAL_AUTH_TOKEN_KEY);
      }
    } else {
      window.sessionStorage.removeItem(TAB_AUTH_TOKEN_KEY);
      window.localStorage.removeItem(GLOBAL_AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}
