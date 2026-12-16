import type { EngineListeners, GameEngine } from '../../../src/engine/GameEngine';
import { encodeMaskRle } from '../../../src/engine/TerrainMask';
import type { EngineEvent, TurnPhase } from '../../../src/engine/types';
import type {
  EngineDeltaSnapshot,
  EngineNetworkSnapshot,
  MatchInitPayload,
  TerrainCarveOp,
} from '../../../src/net/protocol';
import { MAX_CARVE_HISTORY } from './roomShared';

/** Worm keyframe cadence: 60 ticks = 1 s (a multiple of both delta cadences below). */
export const KEYFRAME_EVERY_TICKS = 60;
/** 20 Hz while aiming, walking or waiting: plenty for slow motion. */
const CALM_SEND_EVERY_TICKS = 3;
/** 30 Hz while shots fly, terrain breaks and worms are knocked around. */
const ACTION_SEND_EVERY_TICKS = 2;
const ACTION_PHASES: ReadonlySet<TurnPhase> = new Set([
  'ACTION_ACTIVE',
  'SETTLING',
  'DAMAGE_RESOLUTION',
]);
/** Footsteps fire every 0.18 s while walking: forward at most ~3/s (pure cosmetics). */
const FOOTSTEP_MIN_GAP_MS = 340;
/** A reconnecting client this far behind gets the RLE terrain instead of replaying ops. */
const MAX_INCREMENTAL_CARVES = 200;
const MAX_FULL_REPLAY_CARVES = 300;

/**
 * Everything the server sends about a running match: the terrain op history (for late joiners
 * and reconnects), events and terrain ops waiting for the next state frame, the send cadence
 * and the payloads themselves. One owner, so the rules that keep clients in sync (bundle ops
 * before state, periodic keyframes, never resend a stale baseline) live in one place.
 */
export class MatchNetSync {
  /** Terrain ops since the match started (oldest dropped beyond MAX_CARVE_HISTORY). */
  carveHistory: TerrainCarveOp[] = [];
  /** Terrain version of carveHistory[0]. */
  carveHistoryStartVersion = 0;
  private pendingCarves: TerrainCarveOp[] = [];
  private pendingEvents: EngineEvent[] = [];
  private cachedRle: number[] | null = null;
  private cachedRleVersion = -1;
  private lastFootstepAt = 0;

  reset(): void {
    this.carveHistory = [];
    this.carveHistoryStartVersion = 0;
    this.pendingCarves = [];
    this.pendingEvents = [];
    this.cachedRle = null;
    this.cachedRleVersion = -1;
    this.lastFootstepAt = 0;
  }

  get hasPending(): boolean {
    return this.pendingCarves.length > 0 || this.pendingEvents.length > 0;
  }

  queueEvent(ev: EngineEvent, nowMs: number = Date.now()): void {
    if (ev.type === 'footstep') {
      if (nowMs - this.lastFootstepAt < FOOTSTEP_MIN_GAP_MS) return;
      this.lastFootstepAt = nowMs;
    }
    this.pendingEvents.push(ev);
  }

  /** Records a terrain op: kept for late joiners and sent with the next state frame. */
  pushCarve(op: TerrainCarveOp): void {
    this.carveHistory.push(op);
    if (this.carveHistory.length > MAX_CARVE_HISTORY) {
      const overflow = this.carveHistory.length - MAX_CARVE_HISTORY;
      this.carveHistory.splice(0, overflow);
      this.carveHistoryStartVersion += overflow;
    }
    this.pendingCarves.push(op);
  }

  /** Engine callbacks that feed this sync (pass to `new GameEngine`). */
  engineListeners(): EngineListeners {
    return {
      onEvent: (ev) => this.queueEvent(ev),
      onTerrainCarved: (cx, cy, radius, isFire) =>
        this.pushCarve({
          kind: 'circle',
          cx: Math.round(cx),
          cy: Math.round(cy),
          radius: Math.round(radius),
          ...(isFire ? { isFire: true } : {}),
        }),
      onTerrainBeamCarved: (x0, y0, x1, y1, radius, isFire, path) =>
        this.pushCarve({
          kind: 'beam',
          x0: Math.round(x0),
          y0: Math.round(y0),
          x1: Math.round(x1),
          y1: Math.round(y1),
          radius: Math.round(radius),
          ...(isFire ? { isFire: true } : {}),
          ...(path && path.length > 0 ? { seg: path.slice() } : {}),
        }),
      onTerrainChunkWelded: (op) => this.pushCarve(op),
      onTerrainGirderStamped: (op) => this.pushCarve(op),
      // Beam/dig support checks follow their carve in the same tick: tag that op (shared by the
      // pending queue and the history) so clients and late joiners detach the very same slabs.
      onTerrainSupportChecked: (cx, cy, radius) => {
        const last = this.carveHistory[this.carveHistory.length - 1];
        if (last && last.kind === 'beam' && !last.sup) last.sup = [cx, cy, radius];
      },
    };
  }

  /** Whether this tick sends a state frame, and whether it is a keyframe. */
  cadence(tick: number, phase: TurnPhase): { send: boolean; keyframe: boolean } {
    const every = ACTION_PHASES.has(phase) ? ACTION_SEND_EVERY_TICKS : CALM_SEND_EVERY_TICKS;
    const keyframe = tick % KEYFRAME_EVERY_TICKS === 0;
    return { send: keyframe || tick % every === 0, keyframe };
  }

  /**
   * Next state frame: the delta vs the last one, with the events and terrain ops queued since
   * bundled in (ops always reach clients before the state that depends on them). Null when
   * nothing changed and nothing is queued.
   */
  takeDelta(engine: GameEngine, tick: number, keyframe: boolean = false): EngineDeltaSnapshot | null {
    const events = this.pendingEvents.length > 0 ? this.pendingEvents : null;
    const carves = this.pendingCarves.length > 0 ? this.pendingCarves : null;
    if (events) this.pendingEvents = [];
    if (carves) this.pendingCarves = [];

    let delta = engine.getNetworkDeltaSnapshot(tick, keyframe);
    if (!delta && (events || carves)) {
      delta = {
        d: 1,
        tk: tick,
        tv: engine.terrainVersion,
        et: Math.round(engine.elapsedTime * 10) / 10,
      };
    }
    if (delta) {
      if (events) delta.ev = events;
      if (carves) delta.cv = carves;
    }
    return delta;
  }

  fullSnapshot(engine: GameEngine, tick: number): EngineNetworkSnapshot {
    return engine.getNetworkSnapshot(tick);
  }

  /**
   * Full match state for a (re)joining client. With `knownTerrainVersion` only the missing
   * terrain ops are sent; when the history was truncated or is long, a lossless RLE mask instead.
   */
  buildInitPayload(
    engine: GameEngine,
    tick: number,
    isRankedMatch: boolean,
    updateBaseline: boolean = false,
    knownTerrainVersion?: number,
  ): MatchInitPayload {
    const tv = engine.terrainVersion;
    let carves: TerrainCarveOp[];
    let fromTv: number;
    let terrainRle: number[] | undefined;

    if (
      knownTerrainVersion !== undefined &&
      knownTerrainVersion >= this.carveHistoryStartVersion &&
      knownTerrainVersion <= tv &&
      tv - knownTerrainVersion <= MAX_INCREMENTAL_CARVES
    ) {
      const sliceStart = knownTerrainVersion - this.carveHistoryStartVersion;
      carves = sliceStart < this.carveHistory.length ? this.carveHistory.slice(sliceStart) : [];
      fromTv = knownTerrainVersion;
    } else if (this.carveHistoryStartVersion > 0 || this.carveHistory.length > MAX_FULL_REPLAY_CARVES) {
      carves = [];
      fromTv = tv;
      if (this.cachedRleVersion !== tv || !this.cachedRle) {
        this.cachedRle = encodeMaskRle(engine.terrain.data);
        this.cachedRleVersion = tv;
      }
      terrainRle = this.cachedRle;
    } else {
      carves = this.carveHistory;
      fromTv = 0;
    }

    return {
      config: engine.config,
      carveHistory: carves,
      fromTerrainVersion: fromTv,
      terrainVersion: tv,
      ...(terrainRle ? { terrainRle } : {}),
      isRankedMatch,
      snapshot: engine.getNetworkSnapshot(tick, updateBaseline),
      hud: engine.getHudSnapshot(),
    };
  }
}
