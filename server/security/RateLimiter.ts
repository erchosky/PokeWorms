export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

interface Bucket {
  times: number[];
  head: number;
}

/**
 * In-memory sliding-window rate limiter with O(1) amortized head pointer pruning
 * (avoids per-message `Array.splice()` allocations on 60 Hz WebSocket input paths)
 * and optional auto-pruning timer.
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private cleanupTimer: ReturnType<typeof setInterval> | null;

  constructor(opts?: { autoPrune?: boolean }) {
    if (opts?.autoPrune === false) {
      this.cleanupTimer = null;
    } else {
      this.cleanupTimer = setInterval(() => this.prune(3600_000), 10 * 60_000);
      this.cleanupTimer.unref();
    }
  }

  private pruneBucket(bucket: Bucket, cutoff: number): number {
    const { times } = bucket;
    const len = times.length;
    let head = bucket.head;
    while (head < len && times[head] <= cutoff) {
      head++;
    }
    if (head === len) {
      times.length = 0;
      bucket.head = 0;
      return 0;
    }
    // Compact only occasionally so hot 60/s calls do zero splice allocations
    if (head >= 32 && head * 2 >= len) {
      const activeLen = len - head;
      for (let i = 0; i < activeLen; i++) times[i] = times[head + i];
      times.length = activeLen;
      bucket.head = 0;
      return activeLen;
    }
    bucket.head = head;
    return len - head;
  }

  consume(key: string, maxHits: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const cutoff = now - windowMs;
    let bucket = this.buckets.get(key);
    let activeCount: number;
    if (!bucket) {
      bucket = { times: [], head: 0 };
      this.buckets.set(key, bucket);
      activeCount = 0;
    } else {
      activeCount = this.pruneBucket(bucket, cutoff);
    }

    if (activeCount >= maxHits) {
      const oldest = bucket.times[bucket.head] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    bucket.times.push(now);
    return {
      allowed: true,
      remaining: Math.max(0, maxHits - (activeCount + 1)),
      retryAfterSec: 0,
    };
  }

  check(key: string, maxHits: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const cutoff = now - windowMs;
    const bucket = this.buckets.get(key);
    if (!bucket) {
      return { allowed: true, remaining: maxHits, retryAfterSec: 0 };
    }
    const activeCount = this.pruneBucket(bucket, cutoff);
    if (activeCount === 0) {
      this.buckets.delete(key);
      return { allowed: true, remaining: maxHits, retryAfterSec: 0 };
    }
    if (activeCount >= maxHits) {
      const oldest = bucket.times[bucket.head] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxHits - activeCount),
      retryAfterSec: 0,
    };
  }

  record(key: string, windowMs: number): void {
    const now = Date.now();
    const cutoff = now - windowMs;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { times: [], head: 0 };
      this.buckets.set(key, bucket);
    } else {
      this.pruneBucket(bucket, cutoff);
    }
    bucket.times.push(now);
  }

  /**
   * Removes the most recent entry from a bucket (used to refund a pre-consumed login slot on success).
   */
  unconsumeOne(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.times.length <= bucket.head) return;
    bucket.times.pop();
    if (bucket.times.length <= bucket.head) {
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
    for (const [key, bucket] of this.buckets.entries()) {
      if (this.pruneBucket(bucket, cutoff) === 0) this.buckets.delete(key);
    }
  }
}

export const rateLimiter = new RateLimiter();
