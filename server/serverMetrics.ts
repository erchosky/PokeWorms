/**
 * Process-wide health metrics for capacity planning.
 *
 * Every match room shares ONE Node event loop: a slow tick in any room delays the packets of
 * every other room. Event-loop delay is therefore the number that says whether "the server lags",
 * long before CPU hits 100 %. Exposed (non-production / admin only) through /api/health.
 */
import { monitorEventLoopDelay } from 'node:perf_hooks';

type IntervalHistogram = ReturnType<typeof monitorEventLoopDelay>;

const NS_PER_MS = 1e6;

export interface EventLoopTelemetry {
  /** Event-loop delay percentiles over the current window, in ms (0 = perfectly responsive). */
  loopDelayP50Ms: number;
  loopDelayP99Ms: number;
  loopDelayMaxMs: number;
  /** Process CPU since the previous call, as % of one core. */
  cpuPercent: number;
}

/** Event-loop p99 above this (≈2.5 frames) means rooms already feel it: stop opening new matches. */
const OVERLOAD_LOOP_P99_MS = Number(process.env.OVERLOAD_LOOP_P99_MS || 40);
const OVERLOAD_WINDOW_MS = 5_000;

class ServerMetrics {
  private histogram: IntervalHistogram | null = null;
  /** Short rolling window used only for the overload guard. */
  private guardHistogram: IntervalHistogram | null = null;
  private guardWindowStartedAt = Date.now();
  private lastGuardP99Ms = 0;
  private windowStartedAt = Date.now();
  private lastCpu = process.cpuUsage();
  private lastCpuAt = process.hrtime.bigint();

  start(): void {
    if (this.histogram) return;
    this.histogram = monitorEventLoopDelay({ resolution: 10 });
    this.histogram.enable();
    this.guardHistogram = monitorEventLoopDelay({ resolution: 10 });
    this.guardHistogram.enable();
  }

  /** Starts a fresh percentile window (load tests: exclude the room-creation burst). */
  resetWindow(): void {
    this.start();
    this.histogram!.reset();
    this.windowStartedAt = Date.now();
  }

  /**
   * True while the process is too busy to take another match without slowing the running ones.
   * Based on the last completed 5 s window, so a single hiccup (a match start) never trips it.
   */
  isOverloaded(): boolean {
    // Test runners share one busy event loop across suites: never refuse rooms there
    if (process.env.VITEST && !process.env.POKEWORMS_OVERLOAD_GUARD) return false;
    this.start();
    const now = Date.now();
    if (now - this.guardWindowStartedAt >= OVERLOAD_WINDOW_MS) {
      this.lastGuardP99Ms = Math.max(0, this.guardHistogram!.percentile(99) / NS_PER_MS - 10);
      this.guardHistogram!.reset();
      this.guardWindowStartedAt = now;
    }
    return this.lastGuardP99Ms > OVERLOAD_LOOP_P99_MS;
  }

  /** Percentiles since the window opened; the window restarts every minute so spikes age out. */
  getTelemetry(): EventLoopTelemetry {
    this.start();
    const h = this.histogram!;
    // The histogram includes the 10 ms sampling resolution itself: subtract it so idle reads ~0
    const ms = (ns: number) => Math.max(0, Math.round((ns / NS_PER_MS - 10) * 100) / 100);
    const out: EventLoopTelemetry = {
      loopDelayP50Ms: ms(h.percentile(50)),
      loopDelayP99Ms: ms(h.percentile(99)),
      loopDelayMaxMs: ms(h.max),
      cpuPercent: this.sampleCpuPercent(),
    };
    if (Date.now() - this.windowStartedAt >= 60_000) {
      h.reset();
      this.windowStartedAt = Date.now();
    }
    return out;
  }

  private sampleCpuPercent(): number {
    const now = process.hrtime.bigint();
    const cur = process.cpuUsage();
    const deltaUs = (cur.user - this.lastCpu.user) + (cur.system - this.lastCpu.system);
    const elapsedUs = Number(now - this.lastCpuAt) / 1000;
    this.lastCpu = cur;
    this.lastCpuAt = now;
    if (elapsedUs <= 0) return 0;
    return Math.round((deltaUs / elapsedUs) * 1000) / 10;
  }
}

export const serverMetrics = new ServerMetrics();
