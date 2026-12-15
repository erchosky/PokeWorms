/**
 * One 60 Hz timer for every running match instead of one per room.
 *
 * Node timers drift independently: with a timer per room, matches woke up at scattered moments
 * and paid the timer bookkeeping N times per frame. Here every room advances in the same pass,
 * each with its own wall-clock delta (rooms keep their fixed-step accumulators), and a room that
 * throws never stops the others. The timer only exists while at least one match is playing.
 */
export interface TickTarget {
  /** Real milliseconds since this room's previous frame. */
  onSchedulerFrame(deltaMs: number): void;
  /** A frame threw: the room decides how to recover. */
  onSchedulerError(err: Error): void;
}

const FRAME_MS = 1000 / 60;

class TickScheduler {
  private targets = new Map<TickTarget, number>();
  private targetList: TickTarget[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  add(target: TickTarget): void {
    if (this.targets.has(target)) return;
    this.targets.set(target, performance.now());
    this.targetList = Array.from(this.targets.keys());
    if (!this.timer) this.timer = setInterval(() => this.frame(), FRAME_MS);
  }

  remove(target: TickTarget): void {
    if (!this.targets.delete(target)) return;
    this.targetList = Array.from(this.targets.keys());
    if (this.targets.size === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  has(target: TickTarget): boolean {
    return this.targets.has(target);
  }

  get size(): number {
    return this.targets.size;
  }

  private frame(): void {
    // Snapshot reference: targetList is replaced on add/remove so iteration is allocation-free and mutation-safe
    const list = this.targetList;
    for (let i = 0; i < list.length; i++) {
      const target = list[i];
      const last = this.targets.get(target);
      if (last === undefined) continue;
      const now = performance.now();
      this.targets.set(target, now);
      try {
        target.onSchedulerFrame(now - last);
      } catch (err) {
        try {
          target.onSchedulerError(err instanceof Error ? err : new Error(String(err)));
        } catch (inner) {
          console.error('[TickScheduler] error handler failed:', inner);
          this.remove(target);
        }
      }
    }
  }
}

export const tickScheduler = new TickScheduler();
