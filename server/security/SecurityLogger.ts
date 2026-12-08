import fs from 'node:fs';
import path from 'node:path';
import { resolveServerDataDir } from '../storage/dataDir';

export type SecurityEventType =
  | 'AUTH_LOGIN_FAILED'
  | 'AUTH_RATE_LIMITED'
  | 'AUTH_BANNED_BLOCKED'
  | 'ROOM_FORGED_ACCOUNT_ID'
  | 'ROOM_SPAM_KICK'
  | 'ROOM_INVALID_INPUT'
  | 'ROOM_LIMIT_EXCEEDED'
  | 'CONN_IP_LIMIT_EXCEEDED'
  | 'ELO_ANOMALY'
  | 'ABANDON_PENALTY'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RECOVERED'
  | 'RECOVERY_FAILED'
  | 'RECOVERY_CODE_ROTATED'
  | 'RECOVERY_CODE_ADMIN_ISSUED'
  | 'BAN_APPLIED'
  | 'DB_BACKUP'
  | 'PLAYER_REPORT'
  | 'ADMIN_AUTH_FAILED'
  | 'ADMIN_ACTION'
  | 'TOKEN_ROTATED';

export interface SecurityLogRecord {
  ts: string;
  event: SecurityEventType;
  severity: 'info' | 'warn' | 'high';
  ip?: string;
  userId?: string;
  detail: Record<string, unknown>;
}

const MAX_RECENT = 200;
const MAX_LOG_BYTES = 5 * 1024 * 1024; // Rotate security.log at 5 MB
const MAX_LOG_ROTATIONS = 5;
const MAX_PENDING_LINES = 2000;
const CRITICAL_EVENTS = new Set<SecurityEventType>([
  'PLAYER_REPORT',
  'BAN_APPLIED',
  'ROOM_SPAM_KICK',
  'AUTH_BANNED_BLOCKED',
  'ROOM_FORGED_ACCOUNT_ID',
]);

function resolveDefaultLogPath(): string {
  return path.join(resolveServerDataDir(), 'security.log');
}

class SecurityLogger {
  private logPath: string | null;
  private dirEnsured = false;
  private recent: (SecurityLogRecord | undefined)[] = new Array(MAX_RECENT);
  private recentHead = 0;
  private recentCount = 0;

  // Buffered async flush + per-key throttle to eliminate sync I/O & log-flood DoS on the game thread!
  private pendingLines: { line: string; critical: boolean }[] = [];
  private flushing = false;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private throttleMap = new Map<string, number>();

  constructor() {
    this.logPath = process.env.VITEST
      ? null
      : process.env.POKEWORMS_LOG_PATH || resolveDefaultLogPath();

    if (this.logPath) {
      this.flushTimer = setInterval(() => {
        void this.flushAsync();
      }, 1500);
      this.flushTimer.unref();
    }
  }

  log(
    event: SecurityEventType,
    severity: 'info' | 'warn' | 'high',
    detail: Record<string, unknown> = {},
    ctx?: { ip?: string; userId?: string },
  ): void {
    const now = Date.now();
    // Throttle repetitive/floodable events to at most 1/sec per ip+event so attackers cannot wipe log rotations!
    if (
      event === 'ROOM_INVALID_INPUT' ||
      event === 'AUTH_RATE_LIMITED' ||
      event === 'CONN_IP_LIMIT_EXCEEDED' ||
      event === 'ROOM_FORGED_ACCOUNT_ID' ||
      event === 'ADMIN_AUTH_FAILED'
    ) {
      const tKey = `${event}:${ctx?.ip ?? ''}:${ctx?.userId ?? ''}`;
      const last = this.throttleMap.get(tKey) ?? 0;
      if (now - last < 1000) return;
      this.throttleMap.set(tKey, now);
      // Evict only stale entries (never wipe active throttles when an attacker generates >500 keys!)
      if (this.throttleMap.size > 1000) {
        for (const [k, ts] of this.throttleMap.entries()) {
          if (now - ts >= 5000) this.throttleMap.delete(k);
        }
        // If still over cap under key-flood attack, evict oldest 25% via insertion order
        if (this.throttleMap.size > 2000) {
          let toRemove = 500;
          for (const k of this.throttleMap.keys()) {
            this.throttleMap.delete(k);
            if (--toRemove <= 0) break;
          }
        }
      }
    }

    const entry: SecurityLogRecord = {
      ts: new Date(now).toISOString(),
      event,
      severity,
      ip: ctx?.ip,
      userId: ctx?.userId,
      detail,
    };

    // O(1) ring buffer (no Array.shift()!)
    this.recent[this.recentHead] = entry;
    this.recentHead = (this.recentHead + 1) % MAX_RECENT;
    if (this.recentCount < MAX_RECENT) this.recentCount++;

    if (!process.env.VITEST && this.logPath) {
      const line = JSON.stringify(entry);
      const critical = severity === 'high' || CRITICAL_EVENTS.has(event);
      if (severity === 'high') {
        console.warn(`[SECURITY][HIGH] ${line}`);
      }
      if (this.pendingLines.length < MAX_PENDING_LINES) {
        this.pendingLines.push({ line, critical });
      } else if (critical) {
        // Never lose reports/bans/high-severity events during a low-severity flood: overwrite an old non-critical line
        const dropIdx = this.pendingLines.findIndex((p) => !p.critical);
        if (dropIdx !== -1) {
          this.pendingLines[dropIdx] = { line, critical: true };
        }
      }
    }
  }

  private async flushAsync(): Promise<void> {
    if (this.flushing || !this.logPath || this.pendingLines.length === 0) return;
    this.flushing = true;
    const batch = `${this.pendingLines.map((p) => p.line).join('\n')}\n`;
    this.pendingLines = [];
    try {
      if (!this.dirEnsured) {
        await fs.promises.mkdir(path.dirname(this.logPath), { recursive: true });
        this.dirEnsured = true;
      }
      try {
        const st = await fs.promises.stat(this.logPath);
        if (st.size >= MAX_LOG_BYTES) {
          // Multi-generation rotation (.5 <- .4 <- ... <- .1 <- current)
          for (let gen = MAX_LOG_ROTATIONS; gen >= 2; gen--) {
            await fs.promises
              .rename(`${this.logPath}.${gen - 1}`, `${this.logPath}.${gen}`)
              .catch(() => {});
          }
          await fs.promises.rename(this.logPath, `${this.logPath}.1`).catch(() => {});
        }
      } catch {
        // File does not exist yet
      }
      await fs.promises.appendFile(this.logPath, batch, 'utf8');
    } catch {
      // Ignore filesystem write errors
    } finally {
      this.flushing = false;
    }
  }

  getRecent(limit: number = 50): SecurityLogRecord[] {
    const count = Math.min(limit, this.recentCount);
    const out: SecurityLogRecord[] = [];
    const start = (this.recentHead - count + MAX_RECENT) % MAX_RECENT;
    for (let i = 0; i < count; i++) {
      const rec = this.recent[(start + i) % MAX_RECENT];
      if (rec) out.push(rec);
    }
    return out;
  }

  clearForTesting(): void {
    if (!process.env.VITEST) return;
    this.recent = new Array(MAX_RECENT);
    this.recentHead = 0;
    this.recentCount = 0;
    this.throttleMap.clear();
  }
}

export const securityLogger = new SecurityLogger();
