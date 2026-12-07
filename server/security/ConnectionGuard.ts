import { securityLogger } from './SecurityLogger';

const DEFAULT_MAX_CONNS_PER_IP = Number(process.env.MAX_CONNS_PER_IP || 24);
const DEFAULT_MAX_ROOMS_PER_CREATOR = Number(process.env.MAX_ROOMS_PER_CREATOR || 2);

/**
 * Normalizes IPv4-mapped IPv6 and collapses IPv6 addresses to their /64 network prefix
 * so attackers cannot rotate host suffixes within a single IPv6 allocation to bypass limits.
 */
function collapseIpv6To64(ip: string): string {
  if (!ip.includes(':')) return ip;
  if (ip === '::1') return '::1';
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':').filter(Boolean) : [];
  const right = tail ? tail.split(':').filter(Boolean) : [];
  const missing = Math.max(0, 8 - left.length - right.length);
  const full = [...left, ...Array<string>(missing).fill('0'), ...right].slice(0, 8);
  return `${full.slice(0, 4).map((g) => g.padStart(4, '0').toLowerCase()).join(':')}::/64`;
}

class ConnectionGuard {
  private connsPerIp = new Map<string, number>();
  private roomsPerCreator = new Map<string, Set<string>>();

  normalizeIp(raw: unknown): string {
    if (typeof raw !== 'string' || !raw.trim()) return 'unknown';
    const first = raw.split(',')[0].trim();
    const unmapped = first.startsWith('::ffff:') ? first.slice(7) : first;
    return unmapped.includes(':') ? collapseIpv6To64(unmapped) : unmapped;
  }

  /**
   * Resolves the real client IP without blindly trusting client-spoofed X-Forwarded-For headers.
   * Only honors X-Forwarded-For when TRUST_PROXY=true, and reads the rightmost proxy-appended IP
   * (cannot be forged by a client prepending fake IPs to X-Forwarded-For!).
   */
  resolveTrustedIp(xffHeader: unknown, socketIp: unknown): string {
    if (process.env.TRUST_PROXY === 'true') {
      const rawXff = Array.isArray(xffHeader) ? xffHeader[xffHeader.length - 1] : xffHeader;
      if (typeof rawXff === 'string' && rawXff.trim()) {
        const parts = rawXff
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (parts.length > 0) {
          return this.normalizeIp(parts[parts.length - 1]);
        }
      }
    }
    return this.normalizeIp(socketIp);
  }

  acquireConnection(ipRaw: unknown): boolean {
    const ip = this.normalizeIp(ipRaw);
    const cur = this.connsPerIp.get(ip) ?? 0;
    if (cur >= DEFAULT_MAX_CONNS_PER_IP) {
      securityLogger.log(
        'CONN_IP_LIMIT_EXCEEDED',
        'warn',
        { current: cur, max: DEFAULT_MAX_CONNS_PER_IP },
        { ip },
      );
      return false;
    }
    this.connsPerIp.set(ip, cur + 1);
    return true;
  }

  releaseConnection(ipRaw: unknown): void {
    const ip = this.normalizeIp(ipRaw);
    const cur = this.connsPerIp.get(ip) ?? 0;
    if (cur <= 1) this.connsPerIp.delete(ip);
    else this.connsPerIp.set(ip, cur - 1);
  }

  canCreateRoom(creatorKey: string): boolean {
    const set = this.roomsPerCreator.get(creatorKey);
    const count = set?.size ?? 0;
    if (count >= DEFAULT_MAX_ROOMS_PER_CREATOR) {
      securityLogger.log('ROOM_LIMIT_EXCEEDED', 'warn', {
        creatorKey,
        activeRooms: count,
        max: DEFAULT_MAX_ROOMS_PER_CREATOR,
      });
      return false;
    }
    return true;
  }

  registerRoomCreator(creatorKey: string, roomId: string): void {
    let set = this.roomsPerCreator.get(creatorKey);
    if (!set) {
      set = new Set<string>();
      this.roomsPerCreator.set(creatorKey, set);
    }
    set.add(roomId);
  }

  releaseRoomCreator(creatorKey: string | undefined, roomId: string): void {
    if (!creatorKey) return;
    const set = this.roomsPerCreator.get(creatorKey);
    if (!set) return;
    set.delete(roomId);
    if (set.size === 0) this.roomsPerCreator.delete(creatorKey);
  }

  resetForTesting(): void {
    if (!process.env.VITEST) {
      throw new Error('resetForTesting is only permitted under VITEST.');
    }
    this.connsPerIp.clear();
    this.roomsPerCreator.clear();
  }
}

export const connectionGuard = new ConnectionGuard();
