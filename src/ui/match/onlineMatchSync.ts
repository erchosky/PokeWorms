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
  hiddenTerrain: HiddenTerrainBacklog;
}

/**
 * Feeds server traffic for an online match into the local mirror engine and renderer:
 * match (re)init and terrain resyncs, state deltas, engine events, terrain ops and map pings.
 */
export function attachOnlineMatchHandlers(deps: OnlineMatchSyncDeps): void {
  const { engine, renderer, onlineClient, pingsRef, hiddenTerrain } = deps;
  let lastResyncRequestAt = 0;
  let resyncInFlight = false;

  onlineClient.setMatchHandlers({
    onMatchInit: (payload) => {
      resyncInFlight = false;
      const targetTv = payload.terrainVersion ?? payload.carveHistory.length;
      if (payload.terrainRle && payload.terrainRle.length > 0) {
        engine.applyFullTerrainRle(payload.terrainRle, targetTv);
        renderer.syncTerrain(engine);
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
          engine.applyCarveOp(op, isIncremental && !document.hidden);
        }
        engine.terrainVersion = targetTv;
        if (!isIncremental) {
          renderer.syncTerrain(engine);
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
      }
    },
    onTerrainOp: (op, version) => {
      const rect = engine.applyCarveOp(op, !document.hidden);
      engine.terrainVersion =
        typeof version === 'number'
          ? Math.max(engine.terrainVersion, version)
          : engine.terrainVersion;
      if (document.hidden) {
        if (hiddenTerrain.dirtyRects.length < 160) {
          hiddenTerrain.dirtyRects.push({ rect, scorch: op.kind === 'circle' || op.kind === 'beam' });
        } else {
          hiddenTerrain.needsFullRebuild = true;
        }
      }
    },
    onMapPing: (ping) => {
      const muted = useOnlineStore.getState().mutedPlayerIds;
      if (ping.senderId && muted.includes(ping.senderId)) return;
      pingsRef.current = [...pingsRef.current.slice(-5), ping];
    },
  });
}
