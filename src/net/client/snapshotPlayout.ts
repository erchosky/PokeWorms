/**
 * Adaptive playout (jitter) buffer for the server's 20 Hz state stream.
 *
 * Why: the mirror engine interpolates from the last rendered position to the newest server state
 * over one snapshot interval. Applied the moment they arrive, packets that come in late, early or
 * bunched together (normal on Wi-Fi / mobile / long routes) turn into freezes and jumps: the game
 * "feels laggy" even with a fast server and low bandwidth. Here every packet is held for a short,
 * self-tuning delay and released on the server's own timeline, so the engine gets an even cadence.
 *
 * - The delay follows the measured jitter (≈20 ms on a clean link, up to MAX_DELAY_MS on a bad one).
 * - While the local player is driving their own worm the target delay is 0 ("live" mode): their
 *   worm is already predicted locally, and buffering would only add rubber-banding.
 * - Delay changes are applied by playing slightly slower/faster (never by skipping or freezing),
 *   so switching modes mid-shot keeps projectiles gliding.
 *
 * Packets are delivered strictly in arrival order (WebSocket is ordered), never dropped.
 */

export type PlayoutMode = 'live' | 'smooth';

export interface PlayoutScheduler {
  now(): number;
  requestFrame(cb: (now: number) => void): number;
  cancelFrame(id: number): void;
  isHidden(): boolean;
}

const SERVER_TICK_MS = 1000 / 60;
/** Never buffer more than this, whatever the jitter (keeps turns responsive for spectators). */
export const MAX_DELAY_MS = 220;
/**
 * Floor for the smooth-mode delay. Home Wi-Fi and mobile links regularly spike from ~20 ms to
 * 70+ ms for a packet or two; a 20 ms floor turned each spike into a visible freeze-then-jump
 * before the jitter estimate could react. While watching a turn (never while driving: see
 * 'live') 60 ms more latency is invisible, and it absorbs a whole 50 ms spike.
 */
export const MIN_SMOOTH_DELAY_MS = 60;
/** The delay grows/shrinks by at most this fraction of real time (0.75×–1.5× playback). */
const DELAY_GROW_RATE = 0.25;
const DELAY_SHRINK_RATE = 0.5;
/** The fastest-packet clock reference relaxes this much per packet (tracks latency increases). */
const CLOCK_RELAX_MS_PER_PACKET = 0.4;
/** A packet later than this vs the reference means the route changed: re-anchor the clock. */
const CLOCK_RESET_LATENESS_MS = 600;
/** Safety valve: if this many packets pile up (tab throttled, long stall), flush them all. */
const MAX_QUEUED = 40;

interface QueuedPacket<T> {
  serverMs: number;
  item: T;
}

const browserScheduler: PlayoutScheduler = {
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  requestFrame: (cb) =>
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(cb)
      : (setTimeout(() => cb(browserScheduler.now()), 16) as unknown as number),
  cancelFrame: (id) => {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
    else clearTimeout(id);
  },
  isHidden: () => typeof document !== 'undefined' && document.hidden,
};

export class SnapshotPlayoutBuffer<T> {
  private queue: QueuedPacket<T>[] = [];
  /** serverMs - localMs of the fastest recent packet (null until the first one). */
  private clockOffset: number | null = null;
  private jitterMs = 0;
  private delayMs = 0;
  private lastFrameAt = 0;
  private frameId: number | null = null;
  private modeProvider: () => PlayoutMode = () => 'smooth';

  constructor(
    private readonly deliver: (item: T) => void,
    private readonly scheduler: PlayoutScheduler = browserScheduler,
  ) {}

  /** Decides per frame whether the local player is in control (live) or watching (smooth). */
  setModeProvider(provider: (() => PlayoutMode) | null): void {
    this.modeProvider = provider ?? (() => 'smooth');
  }

  /** Current buffering delay in ms (diagnostics / tests). */
  get currentDelayMs(): number {
    return this.delayMs;
  }

  get estimatedJitterMs(): number {
    return this.jitterMs;
  }

  get queuedCount(): number {
    return this.queue.length;
  }

  push(item: T, serverTick: number): void {
    const now = this.scheduler.now();
    const serverMs = serverTick * SERVER_TICK_MS;
    this.observeArrival(serverMs, now);

    // Hidden tab: rAF is paused, so never hold anything back (events are muted while hidden anyway)
    if (this.scheduler.isHidden()) {
      this.flush();
      this.deliver(item);
      return;
    }
    // Live with no backlog: zero added latency, exactly like an unbuffered client
    if (this.queue.length === 0 && this.delayMs < 1 && this.mode() === 'live') {
      this.deliver(item);
      return;
    }
    this.queue.push({ serverMs, item });
    if (this.queue.length > MAX_QUEUED) {
      this.flush();
      return;
    }
    this.ensureFrameLoop();
  }

  /** Delivers everything still queued, in order (before a full resync, on leave, ...). */
  flush(): void {
    const pending = this.queue;
    this.queue = [];
    for (let i = 0; i < pending.length; i++) this.deliver(pending[i].item);
  }

  /** Drops timing history (new match / new room). Queued packets are flushed, never lost. */
  reset(): void {
    this.flush();
    this.stopFrameLoop();
    this.clockOffset = null;
    this.jitterMs = 0;
    this.delayMs = 0;
    this.lastFrameAt = 0;
  }

  dispose(): void {
    this.reset();
  }

  /** Advances the playout clock and releases due packets. Public for deterministic tests. */
  advance(now: number = this.scheduler.now()): void {
    const dt = this.lastFrameAt > 0 ? Math.max(0, Math.min(100, now - this.lastFrameAt)) : 0;
    this.lastFrameAt = now;

    const target = this.targetDelay();
    if (target > this.delayMs) {
      this.delayMs = Math.min(target, this.delayMs + dt * DELAY_GROW_RATE);
    } else {
      this.delayMs = Math.max(target, this.delayMs - dt * DELAY_SHRINK_RATE);
    }

    if (this.clockOffset === null) {
      this.flush();
      return;
    }
    const playoutServerMs = now + this.clockOffset - this.delayMs;
    while (this.queue.length > 0 && this.queue[0].serverMs <= playoutServerMs) {
      const next = this.queue.shift()!;
      this.deliver(next.item);
    }
  }

  private mode(): PlayoutMode {
    try {
      return this.modeProvider();
    } catch {
      return 'smooth';
    }
  }

  private targetDelay(): number {
    if (this.mode() === 'live') return 0;
    return Math.max(MIN_SMOOTH_DELAY_MS, Math.min(MAX_DELAY_MS, 20 + this.jitterMs * 1.6));
  }

  private observeArrival(serverMs: number, now: number): void {
    const sample = serverMs - now;
    if (this.clockOffset === null) {
      this.clockOffset = sample;
      return;
    }
    // Relax slowly so a single lucky packet can't pin the reference forever
    this.clockOffset -= CLOCK_RELAX_MS_PER_PACKET;
    if (sample > this.clockOffset) {
      this.clockOffset = sample;
    }
    const lateness = this.clockOffset - sample;
    if (lateness > CLOCK_RESET_LATENESS_MS) {
      // Clock jump / long stall / server restart: re-anchor instead of buffering seconds of data
      this.clockOffset = sample;
      this.jitterMs = Math.min(this.jitterMs, MAX_DELAY_MS);
      return;
    }
    // Rise fast on spikes, decay slowly: one bad second keeps the buffer generous for a while
    this.jitterMs =
      lateness > this.jitterMs
        ? this.jitterMs * 0.6 + lateness * 0.4
        : this.jitterMs * 0.985 + lateness * 0.015;
  }

  private ensureFrameLoop(): void {
    if (this.frameId !== null) return;
    const loop = (now: number) => {
      this.frameId = null;
      this.advance(now);
      if (this.queue.length > 0) {
        this.frameId = this.scheduler.requestFrame(loop);
      }
    };
    this.frameId = this.scheduler.requestFrame(loop);
  }

  private stopFrameLoop(): void {
    if (this.frameId !== null) {
      this.scheduler.cancelFrame(this.frameId);
      this.frameId = null;
    }
  }
}
