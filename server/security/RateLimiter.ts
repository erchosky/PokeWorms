export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * In-memory sliding-window rate limiter with in-place head pruning (zero filter allocations
 * on hot paths) and explicit dispose() to prevent timer leaks when rooms close.
 */
export class RateLimiter {
  private buckets = new Map<string, number[]>();
  private cleanupTimer: ReturnType<typeof setInterval> | null;

  constructor() {
    this.cleanupTimer = setInterval(() => this.prune(3600_000), 10 * 60_000);
    this.cleanupTimer.unref();
  }

  private pruneInPlace(list: number[], cutoff: number): void {
    let head = 0;
    const len = list.length;
    while (head < len && list[head] <= cutoff) {
      head++;
    }
    if (head > 0) {
      list.splice(0, head);
    }
  }

  consume(key: string, maxHits: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const cutoff = now - windowMs;
    let active = this.buckets.get(key);
    if (!active) {
      active = [];
      this.buckets.set(key, active);
    } else {
      this.pruneInPlace(active, cutoff);
    }

    if (active.length >= maxHits) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    active.push(now);
    return {
      allowed: true,
      remaining: Math.max(0, maxHits - active.length),
      retryAfterSec: 0,
    };
  }

  check(key: string, maxHits: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const cutoff = now - windowMs;
    const active = this.buckets.get(key);
    if (!active) {
      return { allowed: true, remaining: maxHits, retryAfterSec: 0 };
    }
    this.pruneInPlace(active, cutoff);
    if (active.length === 0) {
      this.buckets.delete(key);
      return { allowed: true, remaining: maxHits, retryAfterSec: 0 };
    }
    if (active.length >= maxHits) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxHits - active.length),
      retryAfterSec: 0,
    };
  }

  record(key: string, windowMs: number): void {
    const now = Date.now();
    const cutoff = now - windowMs;
    let active = this.buckets.get(key);
    if (!active) {
      active = [];
      this.buckets.set(key, active);
    } else {
      this.pruneInPlace(active, cutoff);
    }
    active.push(now);
  }

  /**
   * Removes the most recent entry from a bucket (used to refund a pre-consumed login slot on success).
   */
  unconsumeOne(key: string): void {
    const active = this.buckets.get(key);
    if (!active || active.length === 0) return;
    active.pop();
    if (active.length === 0) {
      this.buckets.delete(key);
    }
  }

  resetKey(key: string): void {
    this.buckets.delete(key);
  }

  clearAll(): void {
    this.buckets.clear();
  }

  dispose(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.buckets.clear();
  }

  private prune(maxAgeMs: number): void {
    const cutoff = Date.now() - maxAgeMs;
    for (const [key, list] of this.buckets.entries()) {
      this.pruneInPlace(list, cutoff);
      if (list.length === 0) this.buckets.delete(key);
    }
  }
}

export const rateLimiter = new RateLimiter();
