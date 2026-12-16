import type { EngineEvent } from '../../engine/types';
import { MutableRefObject } from 'react';
import { soundEngine } from '../../audio/SoundEngine';
import { GameEngine } from '../../engine/GameEngine';
import { getLoadedOnlineClient } from '../../net/onlineRuntime';
import { MapPingPayload } from '../../net/protocol';
import { CanvasRenderer } from '../../renderer/CanvasRenderer';
import { useOnlineStore } from '../../store/useOnlineStore';

/** Terrain changes that arrived while the tab was hidden, applied when it becomes visible again. */
export interface HiddenTerrainBacklog {
  dirtyRects: {
    rect: { minX: number; minY: number; maxX: number; maxY: number };
    scorch: boolean;
  }[];
  needsFullRebuild: boolean;
}

export interface OnlineMatchSyncDeps {
  engine: GameEngine;
  renderer: CanvasRenderer;
  onlineClient: NonNullable<ReturnType<typeof getLoadedOnlineClient>>;
  pingsRef: MutableRefObject<MapPingPayload[]>;
  /** Presentation feedback (haptics, music tension, commentary). */
  onEvent?: (ev: EngineEvent) => void;
  /** The whole map was rebuilt: renderers that keep their own copy (the Ultra compositor) resync. */
  onTerrainResync?: () => void;
}

/**
 * Feeds server traffic for an online match into the local mirror engine and renderer:
 * match (re)init and terrain resyncs, state deltas, engine events, terrain ops and map pings.
 */
export function attachOnlineMatchHandlers(deps: OnlineMatchSyncDeps): void {
  const { engine, renderer, onlineClient, pingsRef, onEvent, onTerrainResync } = deps;
  let lastResyncRequestAt = 0;
  let resyncInFlight = false;

  onlineClient.setMatchHandlers({
    onMatchInit: (payload) => {
      resyncInFlight = false;
      const targetTv = payload.terrainVersion ?? payload.carveHistory.length;
      if (payload.terrainRle && payload.terrainRle.length > 0) {
        engine.applyFullTerrainRle(payload.terrainRle, targetTv);
        renderer.syncTerrain(engine);
        onTerrainResync?.();
      } else if (targetTv !== engine.terrainVersion) {
        const isIncremental =
          payload.fromTerrainVersion !== undefined &&
          payload.fromTerrainVersion === engine.terrainVersion &&
          payload.carveHistory.length <= 120;
        if (!isIncremental) {
          // True full resync: regenerate clean base mask BEFORE replaying carveHistory!
          engine.regenerateBaseTerrain();
        }
        for (const op of payload.carveHistory) {
          engine.applyCarveOp(op, isIncremental);
        }
        engine.terrainVersion = targetTv;
        if (!isIncremental) {
          renderer.syncTerrain(engine);
          onTerrainResync?.();
        }
      }
      engine.applyNetworkSnapshot(payload.snapshot);
    },
    onStateSync: (sync) => {
      const serverTv =
        'd' in sync && sync.d === 1
          ? sync.tv
          : (sync as { terrainVersion?: number }).terrainVersion;
      // Every server terrain bump arrives as an op bundled BEFORE this state, so any gap means
      // ops were missed (e.g. queued while unmounted): ask for an incremental terrain resync.
      if (
        typeof serverTv === 'number' &&
        serverTv > engine.terrainVersion &&
        !resyncInFlight &&
        Date.now() - lastResyncRequestAt > 1500
      ) {
        resyncInFlight = true;
        lastResyncRequestAt = Date.now();
        onlineClient.requestStateSync({
          includeChat: false,
          knownTerrainVersion: engine.terrainVersion,
        });
      } else if (typeof serverTv === 'number' && serverTv <= engine.terrainVersion) {
        resyncInFlight = false;
      }
      engine.applyWireSync(sync);
    },
    onEngineEvent: (ev) => {
      if (!document.hidden) {
        renderer.handleEngineEvent(ev);
        soundEngine.handleEngineEvent(ev);
        onEvent?.(ev);
      }
    },
    onTerrainOp: (op, version) => {
      // Already part of this mask: a (re)join payload can include ops still queued for the next
      // state frame, and a full RLE resync covers every op up to its version.
      if (typeof version === 'number' && version <= engine.terrainVersion) return;
      // The engine's onTerrainRegionDirty listener repaints (or queues while the tab is hidden)
      // the crater AND any slabs/crumbs that broke loose with it.
      engine.applyCarveOp(op, true);
      engine.terrainVersion =
        typeof version === 'number'
          ? Math.max(engine.terrainVersion, version)
          : engine.terrainVersion;
    },
    onMapPing: (ping) => {
      const muted = useOnlineStore.getState().mutedPlayerIds;
      if (ping.senderId && muted.includes(ping.senderId)) return;
      pingsRef.current = [...pingsRef.current.slice(-5), ping];
    },
  });

  // The view was built from the stored match_init. If state frames arrived since (dropped while
  // this view was loading, or a remount mid-match), that snapshot is stale and deltas never
  // repeat unchanged fields: ask for a fresh full state instead of keeping enemies, turn owner
  // or life totals wherever the old snapshot left them.
  if (onlineClient.isMatchInitStale()) {
    resyncInFlight = true;
    lastResyncRequestAt = Date.now();
    onlineClient.requestStateSync({
      includeChat: false,
      knownTerrainVersion: engine.terrainVersion,
    });
  }

  // Driving your own worm: no playout delay (it is predicted locally). Watching: smooth playback.
  onlineClient.setPlayoutModeProvider(() => {
    const phase = engine.turnMachine.phase;
    const driving =
      engine.localPlayerId !== null &&
      (phase === 'PLAYER_CONTROL' || phase === 'CHARGING' || phase === 'RETREAT') &&
      engine.canPlayerControl(engine.localPlayerId);
    return driving ? 'live' : 'smooth';
  });
}
