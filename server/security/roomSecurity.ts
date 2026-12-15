import crypto from 'node:crypto';
import { AuthContext, Client } from '@colyseus/core';
import { PokemonSkinId } from '../../src/data/pokemonSkins';
import { InputState, WORLD_HEIGHT, WORLD_WIDTH } from '../../src/engine/types';
import { accountStore } from '../storage/AccountStore';
import { connectionGuard } from './ConnectionGuard';
import { guestSessionManager } from './GuestSessionManager';
import { RateLimiter } from './RateLimiter';
import { securityLogger } from './SecurityLogger';
import { isReservedDisplayName } from './textSanitizer';

export { isReservedDisplayName };

/**
 * Server-private token authenticating internal MatchmakerService room creations
 * so untrusted clients can NEVER forge isRankedMatch / isMatchedRoom / autoStart / expectedAssignments.
 */
export const INTERNAL_MATCHMAKER_TOKEN = crypto.randomBytes(24).toString('hex');

export interface ResolvedRoomAuth {
  playerId: string;
  isAccount: boolean;
  guestToken?: string;
  authenticatedName?: string;
  authenticatedSkin?: PokemonSkinId;
  elo1v1?: number;
  elo4v4?: number;
  ip: string;
}

export interface RoomAuthJoinOptions {
  authToken?: string;
  guestToken?: string;
  playerId?: string;
}

/**
 * Authenticates a Colyseus room connection:
 * - Checks IP bans and per-IP connection limits using trusted IP resolution.
 * - Rejects any client-supplied `acc_*` playerId without a valid account token.
 * - NEVER trusts client-chosen guest IDs; uses verified signed guestToken or issues a fresh server `guest_<hex>`.
 */
export function resolveRoomAuth(
  options: RoomAuthJoinOptions = {},
  context?: AuthContext,
): ResolvedRoomAuth {
  const xff = context?.headers?.get?.('x-forwarded-for');
  const ip = connectionGuard.resolveTrustedIp(xff, context?.ip || 'unknown');

  const ipBan = accountStore.getActiveBan(null, ip);
  if (ipBan) {
    securityLogger.log(
      'AUTH_BANNED_BLOCKED',
      'high',
      { scope: 'room_ip', reason: ipBan.reason },
      { ip },
    );
    throw new Error('Acceso denegado: red suspendida.');
  }

  if (
    typeof options.playerId === 'string' &&
    options.playerId.trim().startsWith('acc_') &&
    !options.authToken
  ) {
    securityLogger.log(
      'ROOM_FORGED_ACCOUNT_ID',
      'high',
      { attemptedPlayerId: options.playerId.slice(0, 40) },
      { ip },
    );
    throw new Error('Identidad de cuenta inválida: se requiere token de sesión válido.');
  }

  let playerId: string;
  let isAccount = false;
  let guestToken: string | undefined;
  let authenticatedName: string | undefined;
  let authenticatedSkin: PokemonSkinId | undefined;
  let elo1v1: number | undefined;
  let elo4v4: number | undefined;

  if (typeof options.authToken === 'string' && options.authToken.trim()) {
    const account = accountStore.authenticateToken(options.authToken);
    if (!account) {
      if (
        typeof options.playerId === 'string' &&
        options.playerId.trim().startsWith('acc_')
      ) {
        securityLogger.log(
          'ROOM_FORGED_ACCOUNT_ID',
          'high',
          { attemptedPlayerId: options.playerId.slice(0, 40), invalidToken: true },
          { ip },
        );
      }
      throw new Error('Token de sesión inválido o caducado.');
    }
    // IP ban was already checked above; authenticateToken already checked account ban in O(1) memory
    playerId = account.id;
    isAccount = true;
    authenticatedName = account.displayName;
    authenticatedSkin = account.skinId;
    elo1v1 = account.stats1v1.elo;
    elo4v4 = account.stats4v4.elo;
  } else if (typeof options.guestToken === 'string' && options.guestToken.trim()) {
    const verifiedGuest = guestSessionManager.verifyGuestToken(options.guestToken);
    if (!verifiedGuest) {
      const issued = guestSessionManager.issueGuestSession();
      playerId = issued.playerId;
      guestToken = issued.guestToken;
    } else {
      playerId = verifiedGuest;
      guestToken = options.guestToken;
    }
    const guestBan = accountStore.getActiveBan(playerId, null);
    if (guestBan) {
      guestSessionManager.revokeGuest(playerId);
      securityLogger.log(
        'AUTH_BANNED_BLOCKED',
        'high',
        { scope: 'room_guest', reason: guestBan.reason },
        { ip, userId: playerId },
      );
      throw new Error('Acceso denegado: sesión suspendida.');
    }
  } else {
    const issued = guestSessionManager.issueGuestSession();
    playerId = issued.playerId;
    guestToken = issued.guestToken;
  }

  if (!connectionGuard.acquireConnection(ip)) {
    throw new Error('Demasiadas conexiones simultáneas desde tu red.');
  }

  return {
    playerId,
    isAccount,
    guestToken,
    authenticatedName,
    authenticatedSkin,
    elo1v1,
    elo4v4,
    ip,
  };
}

/**
 * Validates and clamps world coordinates, rejecting NaN / Infinity / non-numbers.
 */
export function validateWorldCoords(
  wx: unknown,
  wy: unknown,
  ctx?: { ip?: string; userId?: string; messageType?: string },
): { wx: number; wy: number } | null {
  if (
    typeof wx !== 'number' ||
    typeof wy !== 'number' ||
    !Number.isFinite(wx) ||
    !Number.isFinite(wy)
  ) {
    securityLogger.log(
      'ROOM_INVALID_INPUT',
      'warn',
      { messageType: ctx?.messageType ?? 'coords', wx: String(wx), wy: String(wy) },
      ctx,
    );
    return null;
  }
  return {
    wx: Math.max(0, Math.min(WORLD_WIDTH, wx)),
    wy: Math.max(0, Math.min(WORLD_HEIGHT, wy)),
  };
}

/**
 * Extracts ONLY real boolean properties from a client input patch.
 * In authoritative online rooms, `allowClientFirePower` is FALSE so clients cannot spoof
 * exact aimbot launch power — power comes strictly from server-side charge duration.
 */
const INPUT_BOOL_KEYS = [
  'left',
  'right',
  'up',
  'down',
  'fireHeld',
  'fireJustPressed',
  'fireJustReleased',
  'jumpForward',
  'jumpBack',
  'cancelCharge',
] as const;

export function sanitizeInputPatch(
  raw: unknown,
  allowClientFirePower: boolean = false,
): Partial<InputState> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const out: Partial<InputState> = {};
  let hasValid = false;

  for (let i = 0; i < INPUT_BOOL_KEYS.length; i++) {
    const k = INPUT_BOOL_KEYS[i];
    const v = obj[k];
    if (typeof v === 'boolean') {
      out[k] = v;
      hasValid = true;
    }
  }

  if (
    allowClientFirePower &&
    typeof obj.firePower === 'number' &&
    Number.isFinite(obj.firePower)
  ) {
    out.firePower = Math.max(0.05, Math.min(1, obj.firePower));
    hasValid = true;
  }

  return hasValid ? out : null;
}

/**
 * Lag-compensated shot power reconciliation:
 * Accepts the client's locally-released firePower ONLY within a bounded window around
 * the server's observed charge duration, preventing both lag-induced power drift in ranked
 * AND instant-max-power spoofing cheats.
 */
export function reconcileLagCompensatedPower(
  clientPower: unknown,
  serverChargeRatio: number,
  maxJitterDelta: number = 0.10,
): number | undefined {
  if (typeof clientPower !== 'number' || !Number.isFinite(clientPower)) {
    return undefined;
  }
  const clampedClient = Math.max(0.08, Math.min(1, clientPower));
  const clampedServer = Math.max(0.08, Math.min(1, serverChargeRatio));
  const lo = Math.max(0.08, clampedServer - maxJitterDelta);
  const hi = Math.min(1, clampedServer + maxJitterDelta);
  return Math.max(lo, Math.min(hi, clampedClient));
}

/**
 * Returns true only if the input patch contains at least one active gameplay action
 * (prevents AFK-bypass bots from sending empty `{ left: false }` keepalive packets).
 */
export function isMeaningfulInput(patch: Partial<InputState>): boolean {
  return Boolean(
    patch.left ||
      patch.right ||
      patch.up ||
      patch.down ||
      patch.fireHeld ||
      patch.fireJustPressed ||
      patch.fireJustReleased ||
      patch.jumpForward ||
      patch.jumpBack,
  );
}

export type GuardedMessageKind =
  | 'input'
  | 'aim'
  | 'map_click'
  | 'map_ping'
  | 'chat'
  | 'lobby_action'
  | 'weapon_action'
  | 'ping'
  | 'ping_ack'
  | 'request_state'
  | 'command'
  | 'emote';

/**
 * Per-kind sliding windows. Going over a limit drops the message and counts a spam strike;
 * `lenient` kinds (cosmetic, easy to mash by accident) only drop it.
 */
const MESSAGE_LIMITS: Record<GuardedMessageKind, { max: number; windowMs: number; lenient?: boolean }> = {
  input: { max: 60, windowMs: 1000 },
  aim: { max: 40, windowMs: 1000 },
  map_click: { max: 6, windowMs: 1000 },
  map_ping: { max: 3, windowMs: 5000 },
  chat: { max: 4, windowMs: 10_000 },
  lobby_action: { max: 8, windowMs: 2000 },
  weapon_action: { max: 12, windowMs: 2000 },
  ping: { max: 4, windowMs: 4000 },
  ping_ack: { max: 4, windowMs: 4000 },
  request_state: { max: 3, windowMs: 5000 },
  /** Fuse / airstrike direction toggles. */
  command: { max: 20, windowMs: 1000, lenient: true },
  /** Quick emotes: one every 1.2 s. */
  emote: { max: 1, windowMs: 1200, lenient: true },
};
const GUARDED_KINDS = Object.keys(MESSAGE_LIMITS) as GuardedMessageKind[];

const SPAM_KICK_THRESHOLD = 25;
const STRIKE_WINDOW_MS = 60_000;
const GUEST_IP_KICK_TTL_MS = 5 * 60_000;

/**
 * Per-room WebSocket message rate limiter & sliding-window spam kicker.
 * Persists kicks by playerId (NEVER permanently banning shared household/CGNAT IPs for accounts!),
 * plus a short 5-min guest-only IP cooldown when a guest is kicked so they cannot immediately
 * mint a fresh guest identity to re-enter the same room!
 */
export class RoomMessageGuard {
  private limiter = new RateLimiter({ autoPrune: false });
  private strikeTimestamps = new Map<string, number[]>();
  private lastChatBySession = new Map<string, { text: string; ts: number }>();
  private kickedIdentifiers = new Set<string>();
  private kickedGuestIps = new Map<string, number>();
  private kickedSessions = new Set<string>();

  checkMessage(
    client: Client,
    kind: GuardedMessageKind,
    ctx?: { ip?: string; userId?: string },
  ): boolean {
    if (this.kickedSessions.has(client.sessionId)) {
      return false;
    }

    const spec = MESSAGE_LIMITS[kind];
    const res = this.limiter.consume(`${client.sessionId}:${kind}`, spec.max, spec.windowMs);
    if (res.allowed) return true;
    if (spec.lenient) return false;

    const now = Date.now();
    const cutoff = now - STRIKE_WINDOW_MS;
    let list = this.strikeTimestamps.get(client.sessionId);
    if (!list) {
      list = [];
      this.strikeTimestamps.set(client.sessionId, list);
    } else {
      let head = 0;
      while (head < list.length && list[head] <= cutoff) head++;
      if (head > 0) list.splice(0, head);
    }
    list.push(now);

    if (list.length >= SPAM_KICK_THRESHOLD) {
      this.kickedSessions.add(client.sessionId);
      if (ctx?.userId) {
        // Spam kick revokes abusive guest tokens, but never IP-blocks innocent household members
        this.markKicked(ctx.userId, undefined, ctx.userId.startsWith('guest_'));
      }
      securityLogger.log(
        'ROOM_SPAM_KICK',
        'high',
        { kind, strikes: list.length, sessionId: client.sessionId },
        ctx,
      );
      client.send('room_error', {
        message: 'Expulsado por exceso de mensajes (spam).',
      });
      client.leave(4008, 'Spam rate limit exceeded');
    }
    return false;
  }

  /**
   * Marks a player as kicked from THIS room only.
   * Host kicks NEVER globally revoke a guest's server identity or block their household IP;
   * global revocation is reserved strictly for spam-guard kicks or admin bans.
   */
  markKicked(playerId?: string, guestIp?: string, revokeGlobally: boolean = false): void {
    if (playerId) {
      this.kickedIdentifiers.add(`u:${playerId}`);
      if (revokeGlobally && playerId.startsWith('guest_')) {
        guestSessionManager.revokeGuest(playerId);
      }
    }
    if (revokeGlobally && guestIp && guestIp !== 'unknown') {
      this.kickedGuestIps.set(guestIp, Date.now() + GUEST_IP_KICK_TTL_MS);
    }
  }

  isKicked(playerId?: string, ip?: string, isAccount: boolean = false): boolean {
    if (playerId && this.kickedIdentifiers.has(`u:${playerId}`)) return true;
    // Block kicked guests from simply requesting a fresh guestToken from the same IP;
    // registered accounts on the same household IP remain unaffected!
    if (!isAccount && ip) {
      const exp = this.kickedGuestIps.get(ip);
      if (exp) {
        if (exp > Date.now()) return true;
        this.kickedGuestIps.delete(ip);
      }
    }
    return false;
  }

  isDuplicateChatSpam(sessionId: string, cleanText: string): boolean {
    const now = Date.now();
    const prev = this.lastChatBySession.get(sessionId);
    if (prev && prev.text === cleanText && now - prev.ts < 4000) {
      return true;
    }
    this.lastChatBySession.set(sessionId, { text: cleanText, ts: now });
    return false;
  }

  cleanupSession(sessionId: string): void {
    for (const kind of GUARDED_KINDS) this.limiter.resetKey(`${sessionId}:${kind}`);
    this.strikeTimestamps.delete(sessionId);
    this.lastChatBySession.delete(sessionId);
    this.kickedSessions.delete(sessionId);
  }

  dispose(): void {
    this.limiter.dispose();
    this.strikeTimestamps.clear();
    this.lastChatBySession.clear();
    this.kickedIdentifiers.clear();
    this.kickedGuestIps.clear();
    this.kickedSessions.clear();
  }
}
