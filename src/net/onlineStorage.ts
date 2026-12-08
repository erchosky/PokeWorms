import { POKEMON_SKINS, PokemonSkinId } from '../data/pokemonSkins';

const VALID_SKIN_SET = new Set<string>(POKEMON_SKINS.map((s) => s.id));
const IPV4_10_RE = /^10\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV4_192_RE = /^192\.168\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV4_172_RE = /^172\.(?:1[6-9]|2\d|3[01])\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

export const PROFILE_STORAGE_KEY = 'pokeworms_online_profile_v1';
export const SERVER_URL_STORAGE_KEY = 'pokeworms_online_server_url';
export const MUTED_PLAYERS_STORAGE_KEY = 'pokeworms_muted_players_v1';
export const AUTH_TAB_TOKEN_STORAGE_KEY = 'pokeworms_tab_auth_token';
export const AUTH_GLOBAL_TOKEN_STORAGE_KEY = 'pokeworms_global_auth_token';
const REMEMBER_SESSION_KEY = 'pokeworms_remember_session';

/**
 * "Mantener sesión iniciada" is opt-in: by default the account token only lives in this tab's
 * sessionStorage (gone when the browser closes), so a stolen/shared device does not keep a
 * 30-day token in localStorage.
 */
export function isRememberSessionEnabled(): boolean {
  try {
    return window.localStorage.getItem(REMEMBER_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setRememberSessionEnabled(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(REMEMBER_SESSION_KEY, '1');
      const tabToken = window.sessionStorage.getItem(AUTH_TAB_TOKEN_STORAGE_KEY);
      if (tabToken) window.localStorage.setItem(AUTH_GLOBAL_TOKEN_STORAGE_KEY, tabToken);
    } else {
      window.localStorage.removeItem(REMEMBER_SESSION_KEY);
      window.localStorage.removeItem(AUTH_GLOBAL_TOKEN_STORAGE_KEY);
    }
  } catch {
    // storage blocked
  }
}


/**
 * Strict check for loopback or RFC-1918 IPv4 LAN hosts ONLY.
 * Rejects spoofed domains like "10.evil.com" or "192.168.attacker.com".
 */
export function isLocalDevHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '[::1]' ||
    IPV4_10_RE.test(h) ||
    IPV4_192_RE.test(h) ||
    IPV4_172_RE.test(h)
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
    if (import.meta.env.DEV && isLocalDevHost(window.location.hostname)) {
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
  const fallbackNames = ['Entrenador', 'Red', 'Blue', 'Misty', 'Brock', 'Cynthia', 'Lance'];
  const fallback = {
    name: `${fallbackNames[Math.floor(Math.random() * fallbackNames.length)]}${Math.floor(10 + Math.random() * 89)}`,
    skinId: 'charizorm' as PokemonSkinId,
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      // Persist the random name right away: the store and the network client both call this, and
      // without saving they each rolled a different name (the hub showed "Brock80" while the room
      // showed "Misty39").
      saveOnlineProfile(fallback.name, fallback.skinId);
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<{ name: string; skinId: PokemonSkinId }>;
    const validSkin =
      typeof parsed.skinId === 'string' && VALID_SKIN_SET.has(parsed.skinId)
        ? (parsed.skinId as PokemonSkinId)
        : fallback.skinId;
    return {
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? Array.from(parsed.name.trim()).slice(0, 18).join('')
          : fallback.name,
      skinId: validSkin,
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
