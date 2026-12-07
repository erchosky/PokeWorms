import { PokemonSkinId } from '../data/pokemonSkins';

export const PROFILE_STORAGE_KEY = 'pokeworms_online_profile_v1';
export const SERVER_URL_STORAGE_KEY = 'pokeworms_online_server_url';
export const MUTED_PLAYERS_STORAGE_KEY = 'pokeworms_muted_players_v1';

export function isLocalDevHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.startsWith('192.168.') ||
    hostname.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
  );
}

/**
 * Returns the canonical trusted server URL from build-time env or current origin.
 * Never lets an arbitrary localStorage value silently hijack production auth tokens.
 */
export function getCanonicalServerUrl(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_ONLINE_SERVER_URL;
  if (envUrl && envUrl.trim()) return envUrl.trim();
  if (typeof window !== 'undefined' && window.location?.hostname) {
    if (isLocalDevHost(window.location.hostname)) {
      const protocol = window.location.protocol === 'https:' ? 'https' : 'http';
      return `${protocol}://${window.location.hostname}:2567`;
    }
    return window.location.origin;
  }
  return 'http://localhost:2567';
}

export function normalizeOrigin(url: string): string | null {
  try {
    const clean = url.trim().replace(/^ws(s?):\/\//i, 'http$1://');
    const parsed = new URL(clean);
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Security check: only send bearer auth tokens to the canonical server origin,
 * same-origin hosts, or explicit local dev hosts. Prevents XSS / localStorage
 * server-URL tampering from exfiltrating session tokens to third-party domains.
 */
export function isTrustedAuthOrigin(targetUrl: string): boolean {
  const targetOrigin = normalizeOrigin(targetUrl);
  if (!targetOrigin) return false;
  const canonicalOrigin = normalizeOrigin(getCanonicalServerUrl());
  if (canonicalOrigin && targetOrigin === canonicalOrigin) return true;
  if (typeof window !== 'undefined' && window.location?.origin) {
    if (targetOrigin === window.location.origin.toLowerCase()) return true;
    try {
      const targetHost = new URL(targetOrigin).hostname;
      if (isLocalDevHost(window.location.hostname) && isLocalDevHost(targetHost)) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Resolves the default online server URL.
 * In production, `VITE_ONLINE_SERVER_URL` / same-origin takes precedence over
 * `localStorage` so a tampered localStorage entry cannot redirect players silently.
 * On local dev hosts, a saved LAN/local URL override is still honored.
 */
export function getDefaultServerUrl(): string {
  const canonical = getCanonicalServerUrl();
  if (typeof window !== 'undefined' && window.location?.hostname && isLocalDevHost(window.location.hostname)) {
    try {
      const saved = window.localStorage.getItem(SERVER_URL_STORAGE_KEY);
      if (saved && saved.trim() && isTrustedAuthOrigin(saved.trim())) {
        return saved.trim();
      }
    } catch {
      // storage blocked
    }
  }
  return canonical;
}

export function saveServerUrlOverride(url: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SERVER_URL_STORAGE_KEY, url.trim());
    }
  } catch {
    // storage blocked
  }
}

export function loadSavedOnlineProfile(): { name: string; skinId: PokemonSkinId } {
  const fallbackNames = ['Entrenador', 'Ash', 'Misty', 'Brock', 'Cartman', 'Kenny', 'Randy'];
  const fallback = {
    name: `${fallbackNames[Math.floor(Math.random() * fallbackNames.length)]}${Math.floor(10 + Math.random() * 89)}`,
    skinId: 'charizorm' as PokemonSkinId,
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<{ name: string; skinId: PokemonSkinId }>;
    return {
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim().slice(0, 18)
          : fallback.name,
      skinId: parsed.skinId ?? fallback.skinId,
    };
  } catch {
    return fallback;
  }
}

export function saveOnlineProfile(name: string, skinId: PokemonSkinId): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ name, skinId }));
    }
  } catch {
    // storage blocked
  }
}

export function loadMutedPlayers(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MUTED_PLAYERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === 'string').slice(-100);
    }
  } catch {
    // storage blocked
  }
  return [];
}

export function saveMutedPlayers(ids: string[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MUTED_PLAYERS_STORAGE_KEY, JSON.stringify(ids.slice(-100)));
    }
  } catch {
    // storage blocked
  }
}
