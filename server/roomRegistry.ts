import crypto from 'node:crypto';
import { PublicRoomListing } from '../src/net/protocol';

// Room and group codes are read aloud and copied from another screen: besides I/O/0/1, leave out
// the pairs that look alike in the game font (B/8, S/5, Z/2). 26^6 ≈ 3·10^8 codes.
const CODE_ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY34679';

function randomCode(len: number): string {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export interface RoomKickHandler {
  kickPlayer: (playerId: string, reason: string) => void;
  kickIp?: (ip: string, reason: string) => void;
  /** Server is about to restart: tell players the current match will finish first. */
  notifyDraining?: () => void;
  /** True while a match is being simulated in this room (graceful shutdown waits for these). */
  isMatchInProgress?: () => boolean;
}

class RoomRegistry {
  private matchCodeToRoomId = new Map<string, string>();
  private roomIdToMatchCode = new Map<string, string>();
  private publicListings = new Map<string, PublicRoomListing>();
  private cachedOpenPublicRooms: PublicRoomListing[] | null = null;
  publicRoomsVersion = 1;
  private playerCounts = new Map<string, number>();
  private partyPlayerCounts = new Map<string, number>();
  private totalRoomPlayers = 0;
  private totalPartyPlayers = 0;

  private partyCodeToRoomId = new Map<string, string>();
  private roomIdToPartyCode = new Map<string, string>();

  // Active room kick hooks so live bans / logout-all / password-change disconnect open sockets immediately!
  private kickHandlers = new Map<string, RoomKickHandler>();

  // O(1) ring buffer tick telemetry with periodic max reset (every 5 min) + p95/p99
  private tickSamplesMs = new Float64Array(240);
  private tickSampleHead = 0;
  private tickSampleCount = 0;
  private maxTickMs = 0;
  private maxTickResetAt = Date.now();

  // Bounded ring of recent room exceptions (visible to admins via /api/health) for post-mortem debugging
  private recentRoomErrors: Array<{ ts: number; roomId: string; method: string; message: string; stack?: string }> = [];

  recordRoomError(roomId: string, method: string, err: Error): void {
    this.recentRoomErrors.push({
      ts: Date.now(),
      roomId,
      method,
      message: String(err?.message ?? err).slice(0, 300),
      stack: typeof err?.stack === 'string' ? err.stack.split('\n').slice(0, 8).join('\n') : undefined,
    });
    if (this.recentRoomErrors.length > 100) this.recentRoomErrors.shift();
  }

  getRecentRoomErrors(): ReadonlyArray<{ ts: number; roomId: string; method: string; message: string; stack?: string }> {
    return this.recentRoomErrors;
  }

  recordTickDuration(ms: number): void {
    // Only read wall-clock every 240 ticks (~4 s per room) instead of 60 * N_rooms times/sec
    if (this.tickSampleHead === 0) {
      const now = Date.now();
      if (now - this.maxTickResetAt >= 5 * 60_000) {
        this.maxTickMs = 0;
        this.maxTickResetAt = now;
      }
    }
    if (ms > this.maxTickMs) this.maxTickMs = ms;
    this.tickSamplesMs[this.tickSampleHead] = ms;
    this.tickSampleHead = (this.tickSampleHead + 1) % this.tickSamplesMs.length;
    if (this.tickSampleCount < this.tickSamplesMs.length) this.tickSampleCount++;
  }

  getTickTelemetry(): { avgTickMs: number; p95TickMs: number; p99TickMs: number; maxTickMs: number } {
    let sum = 0;
    const count = this.tickSampleCount;
    for (let i = 0; i < count; i++) sum += this.tickSamplesMs[i];
    const avg = count > 0 ? sum / count : 0;
    let p95 = 0;
    let p99 = 0;
    if (count > 0) {
      const sorted = this.tickSamplesMs.slice(0, count).sort((a, b) => a - b);
      p95 = sorted[Math.min(count - 1, Math.floor(count * 0.95))];
      p99 = sorted[Math.min(count - 1, Math.floor(count * 0.99))];
    }
    return {
      avgTickMs: Math.round(avg * 100) / 100,
      p95TickMs: Math.round(p95 * 100) / 100,
      p99TickMs: Math.round(p99 * 100) / 100,
      maxTickMs: Math.round(this.maxTickMs * 100) / 100,
    };
  }

  // ==================== GRACEFUL SHUTDOWN (deploys / PM2 restarts never kill live matches) ====================
  private draining = false;

  isDraining(): boolean {
    return this.draining;
  }

  /** Stops new matches from starting and warns every room; running matches keep playing. */
  beginDraining(): void {
    if (this.draining) return;
    this.draining = true;
    for (const h of this.kickHandlers.values()) {
      try {
        h.notifyDraining?.();
      } catch {
        // isolate per-room errors
      }
    }
  }

  countMatchesInProgress(): number {
    let n = 0;
    for (const h of this.kickHandlers.values()) {
      try {
        if (h.isMatchInProgress?.()) n++;
      } catch {
        // ignore
      }
    }
    return n;
  }

  registerKickHandler(roomId: string, handler: RoomKickHandler): void {
    this.kickHandlers.set(roomId, handler);
  }

  unregisterKickHandler(roomId: string): void {
    this.kickHandlers.delete(roomId);
  }

  kickPlayerEverywhere(playerId: string, reason: string): void {
    for (const h of this.kickHandlers.values()) {
      try {
        h.kickPlayer(playerId, reason);
      } catch {
        // isolate per-room errors
      }
    }
  }

  kickIpEverywhere(ip: string, reason: string): void {
    for (const h of this.kickHandlers.values()) {
      try {
        h.kickIp?.(ip, reason);
      } catch {
        // isolate per-room errors
      }
    }
  }

  allocateMatchCode(roomId: string): string {
    let code = '';
    while (!code || this.matchCodeToRoomId.has(code)) {
      code = randomCode(6);
    }
    this.matchCodeToRoomId.set(code, roomId);
    this.roomIdToMatchCode.set(roomId, code);
    return code;
  }

  getMatchCodeForRoom(roomId: string): string | undefined {
    return this.roomIdToMatchCode.get(roomId);
  }

  releaseMatchRoom(roomId: string): void {
    const code = this.roomIdToMatchCode.get(roomId);
    if (code) {
      this.matchCodeToRoomId.delete(code);
      this.roomIdToMatchCode.delete(roomId);
    }
    if (this.publicListings.delete(roomId)) {
      this.cachedOpenPublicRooms = null;
      this.publicRoomsVersion++;
    }
    const prevCount = this.playerCounts.get(roomId);
    if (prevCount !== undefined) {
      this.totalRoomPlayers -= prevCount;
      this.playerCounts.delete(roomId);
    }
    this.kickHandlers.delete(roomId);
  }

  resolveMatchCode(code: string): string | undefined {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return this.matchCodeToRoomId.get(clean);
  }

  upsertPublicListing(listing: PublicRoomListing): void {
    this.publicListings.set(listing.roomId, listing);
    this.cachedOpenPublicRooms = null;
    this.publicRoomsVersion++;
  }

  removePublicListing(roomId: string): void {
    if (this.publicListings.delete(roomId)) {
      this.cachedOpenPublicRooms = null;
      this.publicRoomsVersion++;
    }
  }

  setRoomPlayerCount(roomId: string, count: number): void {
    const prev = this.playerCounts.get(roomId) ?? 0;
    this.totalRoomPlayers += count - prev;
    this.playerCounts.set(roomId, count);
  }

  setPartyPlayerCount(partyRoomId: string, count: number): void {
    const prev = this.partyPlayerCounts.get(partyRoomId) ?? 0;
    this.totalPartyPlayers += count - prev;
    this.partyPlayerCounts.set(partyRoomId, count);
  }

  listPublicRooms(): PublicRoomListing[] {
    if (!this.cachedOpenPublicRooms) {
      const open: PublicRoomListing[] = [];
      for (const r of this.publicListings.values()) {
        if ((r.phase === 'lobby' && r.playersCount < r.maxPlayers) || r.phase === 'playing') {
          open.push(r);
        }
      }
      this.cachedOpenPublicRooms = open;
    }
    return this.cachedOpenPublicRooms;
  }

  getStats(): { activeRooms: number; onlinePlayers: number } {
    return {
      activeRooms: this.roomIdToMatchCode.size,
      onlinePlayers: Math.max(0, this.totalRoomPlayers + this.totalPartyPlayers),
    };
  }

  allocatePartyCode(partyRoomId: string): string {
    let code = '';
    while (!code || this.partyCodeToRoomId.has(code)) {
      code = randomCode(6);
    }
    this.partyCodeToRoomId.set(code, partyRoomId);
    this.roomIdToPartyCode.set(partyRoomId, code);
    return code;
  }

  releasePartyRoom(partyRoomId: string): void {
    const code = this.roomIdToPartyCode.get(partyRoomId);
    if (code) {
      this.partyCodeToRoomId.delete(code);
      this.roomIdToPartyCode.delete(partyRoomId);
    }
    const prevParty = this.partyPlayerCounts.get(partyRoomId);
    if (prevParty !== undefined) {
      this.totalPartyPlayers -= prevParty;
      this.partyPlayerCounts.delete(partyRoomId);
    }
    this.kickHandlers.delete(partyRoomId);
  }

  resolvePartyCode(code: string): string | undefined {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return this.partyCodeToRoomId.get(clean);
  }
}

export const roomRegistry = new RoomRegistry();
