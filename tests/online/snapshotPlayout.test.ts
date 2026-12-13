import { describe, expect, it } from 'vitest';
import {
  MAX_DELAY_MS,
  PlayoutMode,
  PlayoutScheduler,
  SnapshotPlayoutBuffer,
} from '../../src/net/client/snapshotPlayout';

/** Manual clock: frames only run when the test advances time. */
function makeScheduler() {
  let now = 1000;
  let hidden = false;
  const frames = new Map<number, (t: number) => void>();
  let seq = 1;
  const scheduler: PlayoutScheduler = {
    now: () => now,
    requestFrame: (cb) => {
      const id = seq++;
      frames.set(id, cb);
      return id;
    },
    cancelFrame: (id) => {
      frames.delete(id);
    },
    isHidden: () => hidden,
  };
  const runFramesUntil = (target: number, step = 16) => {
    while (now < target) {
      now = Math.min(target, now + step);
      const pending = Array.from(frames.entries());
      frames.clear();
      for (const [, cb] of pending) cb(now);
    }
  };
  return {
    scheduler,
    runFramesUntil,
    get now() {
      return now;
    },
    setHidden: (v: boolean) => {
      hidden = v;
    },
  };
}

const TICK_MS = 1000 / 60;

describe('SnapshotPlayoutBuffer', () => {
  it('releases jittery packets at an even cadence once the delay has adapted', () => {
    const clock = makeScheduler();
    const deliveredAt: { tick: number; at: number }[] = [];
    const buf = new SnapshotPlayoutBuffer<number>((tick) => deliveredAt.push({ tick, at: clock.now }), clock.scheduler);

    // 20 Hz server stream (every 3 ticks), arriving with up to 45 ms of random-ish lateness
    const lateness = [0, 40, 5, 45, 10, 0, 35, 20, 0, 45, 15, 30, 0, 40, 5, 25];
    let tick = 0;
    const base = clock.now;
    for (let i = 0; i < 160; i++) {
      tick += 3;
      const arrival = base + tick * TICK_MS + lateness[i % lateness.length];
      clock.runFramesUntil(arrival, 4);
      buf.push(tick, tick);
    }
    clock.runFramesUntil(clock.now + 400, 4);

    expect(deliveredAt.map((d) => d.tick)).toEqual(Array.from({ length: 160 }, (_, i) => (i + 1) * 3));
    // After warm-up, spacing between deliveries stays close to the 50 ms server cadence
    const settled = deliveredAt.slice(80, 150);
    const gaps = settled.slice(1).map((d, i) => d.at - settled[i].at);
    for (const g of gaps) {
      expect(g).toBeGreaterThan(30);
      expect(g).toBeLessThan(70);
    }
    expect(buf.currentDelayMs).toBeGreaterThan(20);
    expect(buf.currentDelayMs).toBeLessThanOrEqual(MAX_DELAY_MS);
  });

  it('delivers immediately in live mode with no backlog', () => {
    const clock = makeScheduler();
    const got: number[] = [];
    const buf = new SnapshotPlayoutBuffer<number>((n) => got.push(n), clock.scheduler);
    let mode: PlayoutMode = 'live';
    buf.setModeProvider(() => mode);
    buf.push(1, 3);
    buf.push(2, 6);
    expect(got).toEqual([1, 2]);
    mode = 'smooth';
    buf.push(3, 9);
    expect(got).toEqual([1, 2]);
    clock.runFramesUntil(clock.now + 300);
    expect(got).toEqual([1, 2, 3]);
  });

  it('never holds packets while the tab is hidden and flushes on reset', () => {
    const clock = makeScheduler();
    const got: number[] = [];
    const buf = new SnapshotPlayoutBuffer<number>((n) => got.push(n), clock.scheduler);
    buf.push(1, 3);
    buf.push(2, 6);
    buf.reset();
    expect(got).toEqual([1, 2]);
    clock.setHidden(true);
    buf.push(3, 9);
    expect(got).toEqual([1, 2, 3]);
  });

  it('re-anchors instead of buffering seconds of data after a long stall', () => {
    const clock = makeScheduler();
    const got: number[] = [];
    const buf = new SnapshotPlayoutBuffer<number>((n) => got.push(n), clock.scheduler);
    buf.push(1, 3);
    clock.runFramesUntil(clock.now + 3000);
    buf.push(2, 6); // arrives ~3 s "late"
    clock.runFramesUntil(clock.now + MAX_DELAY_MS + 50);
    expect(got).toEqual([1, 2]);
    expect(buf.currentDelayMs).toBeLessThanOrEqual(MAX_DELAY_MS);
  });
});
