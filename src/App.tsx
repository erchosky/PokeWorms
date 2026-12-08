import {
  Component,
  ErrorInfo,
  lazy,
  memo,
  ReactNode,
  RefObject,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { DEFAULT_COSMETICS } from './data/progression';
import { getSchemeById } from './data/schemes';
import { getWeaponById, WEAPONS, WeaponId } from './data/weapons';
import { GameEngine } from './engine/GameEngine';
import {
  GamepadPoller,
  isEditableEventTarget,
  matchesActionKey,
} from './engine/InputManager';
import { saveLocalMatch } from './engine/MatchPersistence';
import { InputState, TimeOfDay } from './engine/types';
import { reportClientError } from './net/errorReporter';
import { getLoadedOnlineClient, getOnlineClient } from './net/onlineRuntime';
import { MapPingPayload } from './net/protocol';
import { CanvasRenderer } from './renderer/CanvasRenderer';
import { assetLoader } from './renderer/AssetLoader';
import { spriteLoader } from './renderer/SpriteLoader';
import { qualityProfile, targetDprFor } from './renderer/graphicsQuality';
import { getBattleTrackForBiome, musicSequencer } from './audio/MusicSequencer';
import { soundEngine } from './audio/SoundEngine';
import { useGameStore } from './store/useGameStore';
import { useOnlineStore } from './store/useOnlineStore';
import { GameHUD } from './ui/GameHUD';
import { MainMenu } from './ui/MainMenu';
import { MatchIntroOverlay } from './ui/MatchIntroOverlay';
import { isPhonePortrait } from './ui/orientation';
import { RotateDeviceOverlay } from './ui/RotateDeviceOverlay';
import { ToastContainer } from './ui/ToastContainer';
import { createTutorialDirector, TutorialDirector } from './ui/tutorialDirector';

const AchievementsModal = lazy(() =>
  import('./ui/AchievementsModal').then((m) => ({ default: m.AchievementsModal })),
);
const OnlineMatchOverlay = lazy(() =>
  import('./ui/OnlineMatchOverlay').then((m) => ({ default: m.OnlineMatchOverlay })),
);
const PauseModal = lazy(() =>
  import('./ui/PauseModal').then((m) => ({ default: m.PauseModal })),
);
const TutorialOverlay = lazy(() =>
  import('./ui/TutorialOverlay').then((m) => ({ default: m.TutorialOverlay })),
);
const WeaponArsenal = lazy(() =>
  import('./ui/WeaponArsenal').then((m) => ({ default: m.WeaponArsenal })),
);

const MatchSetup = lazy(() =>
  import('./ui/MatchSetup').then((m) => ({ default: m.MatchSetup })),
);
const OnlineHub = lazy(() =>
  import('./ui/OnlineHub').then((m) => ({ default: m.OnlineHub })),
);
const VictoryScreen = lazy(() =>
  import('./ui/VictoryScreen').then((m) => ({ default: m.VictoryScreen })),
);
const TypeChartModal = lazy(() =>
  import('./ui/TypeChartModal').then((m) => ({ default: m.TypeChartModal })),
);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Error inesperado' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('PokéWorms UI error:', error, info);
    reportClientError('react.errorBoundary', error, true);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-100 p-6">
          <div className="max-w-md w-full bg-slate-900 p-6 rounded-2xl comic-border text-center space-y-4">
            <h1 className="text-2xl font-black text-rose-400">
              ¡Vaya! Algo explotó de más
            </h1>
            <p className="text-sm text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                void useOnlineStore.getState().leaveOnlineSession();
                useGameStore.getState().returnToMenu();
              }}
              className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
            >
              Volver al Menú Principal
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Isolated HUD subscriber so high-frequency HUD emissions NEVER re-render MatchView or the canvas tree!
 */
const MatchHudLayer = memo(function MatchHudLayer({
  minimapRef,
  fpsRef,
  inOnlineMatch,
  unlockAllTurn1,
  onMinimapClick,
  onCenterCamera,
  onSetFuse,
  onToggleAirstrikeDir,
  onRepeatLastShot,
  onCapturePhoto,
  onRotateGirder,
  onTouchInput,
  onResetInputs,
  onSelectWeapon,
  onGetEmoteTarget,
  onCloseArsenal,
}: {
  minimapRef: RefObject<HTMLCanvasElement | null>;
  fpsRef: RefObject<HTMLSpanElement | null>;
  inOnlineMatch: boolean;
  unlockAllTurn1: boolean;
  onMinimapClick: (wx: number, wy: number) => void;
  onCenterCamera: () => void;
  onSetFuse: (s: number) => void;
  onToggleAirstrikeDir: () => void;
  onRepeatLastShot?: () => void;
  onCapturePhoto?: () => void;
  onRotateGirder: (deltaRad: number) => void;
  onTouchInput: (patch: Partial<InputState>) => void;
  onResetInputs: () => void;
  onSelectWeapon: (id: WeaponId) => void;
  onGetEmoteTarget: () => { x: number; y: number } | undefined;
  onCloseArsenal: () => void;
}) {
  const hud = useGameStore((s) => s.hud);
  const arsenalOpen = useGameStore((s) => s.arsenalOpen);
  const setArsenalOpen = useGameStore((s) => s.setArsenalOpen);
  const onlinePlayerId = useOnlineStore((s) => s.playerId);

  const isLocalPlayersTurn = Boolean(
    hud &&
      (inOnlineMatch
        ? hud.activeWormOwnerPlayerId === onlinePlayerId && !hud.activeWormBotControlled
        : hud.activeTeamController === 'human' && !hud.activeWormBotControlled),
  );

  // Auto-close Arsenal when local player loses turn control
  useEffect(() => {
    if (!isLocalPlayersTurn && arsenalOpen) {
      setArsenalOpen(false);
    }
  }, [isLocalPlayersTurn, arsenalOpen, setArsenalOpen]);

  // "¡Es tu turno!" alert: audio chime + mobile vibrate + flashing document.title!
  const prevTurnActiveRef = useRef(false);
  const hudPhase = hud?.phase;
  useEffect(() => {
    const baseTitle = 'PokéWorms · Artillería 2D';
    const isNowMyTurn = Boolean(
      isLocalPlayersTurn &&
        (hudPhase === 'PLAYER_CONTROL' || hudPhase === 'TURN_INTRO'),
    );

    if (isNowMyTurn && !prevTurnActiveRef.current) {
      soundEngine.handleEngineEvent({ type: 'turn_start' });
      // Only vibrate on actual touch/mobile devices (skip desktop vibrate calls!)
      if (window.matchMedia?.('(pointer: coarse)').matches) {
        try {
          navigator.vibrate?.([80, 40, 80]);
        } catch {
          // ignore unsupported vibrate
        }
      }
    }
    prevTurnActiveRef.current = isNowMyTurn;

    // Set clear tab title without running a 950ms setInterval for the entire turn!
    document.title =
      isNowMyTurn && inOnlineMatch
        ? '🔥 ¡ES TU TURNO! — PokéWorms'
        : baseTitle;

    return () => {
      document.title = baseTitle;
    };
  }, [isLocalPlayersTurn, hudPhase, inOnlineMatch]);

  if (!hud) return null;

  return (
    <>
      <GameHUD
        hud={hud}
        minimapRef={minimapRef}
        fpsRef={fpsRef}
        canControlOverride={inOnlineMatch ? isLocalPlayersTurn : undefined}
        onMinimapClick={onMinimapClick}
        onCenterCamera={onCenterCamera}
        onSetFuse={onSetFuse}
        onToggleAirstrikeDir={onToggleAirstrikeDir}
        onSelectWeapon={onSelectWeapon}
        onRepeatLastShot={onRepeatLastShot}
        onCapturePhoto={onCapturePhoto}
        onRotateGirder={onRotateGirder}
        onTouchInput={onTouchInput}
        onResetInputs={onResetInputs}
      />

      <Suspense fallback={null}>
        {inOnlineMatch && (
          <OnlineMatchOverlay
            isLocalPlayersTurn={isLocalPlayersTurn}
            activeWormName={hud.activeWormName}
            activeWormOwnerName={hud.activeWormOwnerName}
            activeWormOwnerPlayerId={hud.activeWormOwnerPlayerId}
            activeWormBotControlled={Boolean(hud.activeWormBotControlled)}
            turnsUntilMyTurn={hud.turnsUntilMyTurn ?? null}
            onGetEmoteTarget={onGetEmoteTarget}
          />
        )}

        {arsenalOpen && (
          <WeaponArsenal
            open={arsenalOpen}
            onClose={onCloseArsenal}
            ammo={hud.activeTeamAmmo}
            selectedWeapon={hud.selectedWeapon}
            turnCount={hud.activeTeamTurnNumber}
            unlockAllTurn1={unlockAllTurn1}
            nearestEnemyType={hud.nearestEnemyType}
            nearestEnemyName={hud.nearestEnemyName}
            grenadeFuse={hud.grenadeFuse}
            onSetFuse={onSetFuse}
            onSelectWeapon={onSelectWeapon}
          />
        )}
      </Suspense>
    </>
  );
});

function MatchView() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const fpsRef = useRef<HTMLSpanElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const victoryTimeoutRef = useRef<number | null>(null);
  const pingsRef = useRef<MapPingPayload[]>([]);
  const [loopError, setLoopError] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [introTimeOfDay, setIntroTimeOfDay] = useState<TimeOfDay>('day');

  const activeMatchConfig = useGameStore((s) => s.activeMatchConfig);
  const matchRunId = useGameStore((s) => s.matchRunId);
  const pauseOpen = useGameStore((s) => s.pauseOpen);
  const typeChartOpen = useGameStore((s) => s.typeChartOpen);
  const particleQuality = useGameStore((s) => s.particleQuality);
  const screenShake = useGameStore((s) => s.screenShake);
  const colorblindMode = useGameStore((s) => s.colorblindMode);
  const textScale = useGameStore((s) => s.textScale);
  const overheadMode = useGameStore((s) => s.overheadMode);
  const trainerProfile = useGameStore((s) => s.trainerProfile);
  const photoMode = useGameStore((s) => s.photoMode);
  const photoFilter = useGameStore((s) => s.photoFilter);
  const setHud = useGameStore((s) => s.setHud);
  const finishMatch = useGameStore((s) => s.finishMatch);
  const setArsenalOpen = useGameStore((s) => s.setArsenalOpen);
  const setPauseOpen = useGameStore((s) => s.setPauseOpen);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const inOnlineMatch = useOnlineStore((s) => s.inOnlineMatch);
  const mutedPlayerIds = useOnlineStore((s) => s.mutedPlayerIds);
  const cosmetics = trainerProfile.cosmetics ?? DEFAULT_COSMETICS;

  useEffect(() => {
    rendererRef.current?.setMutedPlayerIds(mutedPlayerIds);
  }, [mutedPlayerIds, matchRunId]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.camera.shakeScale = screenShake;
    }
    if (rendererRef.current) {
      rendererRef.current.colorblindMode = colorblindMode;
      rendererRef.current.overheadMode = overheadMode;
      rendererRef.current.tombstoneStyle = cosmetics.tombstoneStyle;
      rendererRef.current.shotTrailStyle = cosmetics.shotTrailStyle;
      rendererRef.current.speechBubbleScale =
        textScale === 'xlarge' ? 1.32 : textScale === 'large' ? 1.16 : 1.0;
      rendererRef.current.photoFilter = photoMode ? photoFilter : 'none';
    }
  }, [
    screenShake,
    colorblindMode,
    overheadMode,
    cosmetics.tombstoneStyle,
    cosmetics.shotTrailStyle,
    textScale,
    photoMode,
    photoFilter,
    matchRunId,
  ]);

  // Pause arcade music & suspend AudioContext cleanly when paused/modals open
  useEffect(() => {
    const isPaused = pauseOpen || typeChartOpen;
    musicSequencer.setPaused(isPaused);
    if (isPaused) {
      soundEngine.suspend();
    } else {
      soundEngine.resume();
    }
    return () => {
      musicSequencer.setPaused(false);
    };
  }, [pauseOpen, typeChartOpen]);

  useEffect(() => {
    if (!activeMatchConfig) return;
    // Preload ALL skins participating in this match (never show fallback silhouettes mid-match!)
    const matchSkins = Array.from(
      new Set(activeMatchConfig.teams.flatMap((t) => t.members.map((m) => m.skinId))),
    );
    spriteLoader.preloadAll(matchSkins);
    soundEngine.preloadCries(matchSkins);
    assetLoader.preloadMatchAssets(activeMatchConfig.biome);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let victoryScheduled = false;
    let lastSavedTurn = -1;
    const isTutorial = Boolean(activeMatchConfig.tutorial);
    let tutorialDirector: TutorialDirector | null = null;
    const renderer = new CanvasRenderer();
    const initStore = useGameStore.getState();
    renderer.particles.setQuality(initStore.particleQuality);
    renderer.colorblindMode = initStore.colorblindMode;
    renderer.speechBubbleScale =
      initStore.textScale === 'xlarge' ? 1.32 : initStore.textScale === 'large' ? 1.16 : 1.0;
    rendererRef.current = renderer;

    const engine = new GameEngine(activeMatchConfig, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        if (snapshot.suddenDeathActive && musicSequencer.getTrack() !== 'sudden_death') {
          musicSequencer.setTrack('sudden_death');
        }
        // Auto-save local offline match asynchronously (never blocks onHudUpdate!) with full terrain RLE & PRNG
        if (
          !isTutorial &&
          !useOnlineStore.getState().inOnlineMatch &&
          snapshot.phase === 'PLAYER_CONTROL' &&
          snapshot.turnCount !== lastSavedTurn
        ) {
          lastSavedTurn = snapshot.turnCount;
          window.setTimeout(() => {
            if (engineRef.current === engine) {
              const savedOk = saveLocalMatch(engine.exportLocalSaveState());
              if (!savedOk) {
                reportClientError('saveLocalMatch', 'No se pudo guardar la partida local (cuota/almacenamiento)', false);
              }
            }
          }, 0);
        }
        if (
          snapshot.phase === 'MATCH_OVER' &&
          snapshot.matchSummary &&
          !victoryScheduled &&
          !isTutorial
        ) {
          victoryScheduled = true;
          const summary = snapshot.matchSummary;
          // Persist replay asynchronously so MATCH_OVER tick stays fast
          window.setTimeout(() => {
            engine.replayRecorder.persistLastReplay(
              summary.bestShot ?? null,
              summary.finalKillShot ?? null,
            );
          }, 0);
          // Online balance telemetry is recorded authoritatively ONCE on the server. Offline matches
          // (vs CPU, most of the play time) are reported by the client — only with a registered account.
          if (
            !useOnlineStore.getState().inOnlineMatch &&
            useOnlineStore.getState().account &&
            !activeMatchConfig.tutorial &&
            !activeMatchConfig.demoMode
          ) {
            const client = getLoadedOnlineClient();
            if (client) {
              const weapons: Record<string, { shots: number; totalDamage: number; kos: number }> = {};
              for (const [wid, st] of Object.entries(summary.weaponTelemetry ?? {})) {
                if (st) weapons[wid] = { shots: st.uses, totalDamage: st.totalDamage, kos: st.kos };
              }
              const skins: Record<string, { picks: number; wins: number; kos: number }> = {};
              for (const [sid, st] of Object.entries(summary.skinTelemetry ?? {})) {
                const prev = skins[sid] ?? { picks: 0, wins: 0, kos: 0 };
                skins[sid] = { picks: prev.picks + 1, wins: prev.wins + (st.won ? 1 : 0), kos: prev.kos + st.kos };
              }
              const humanTeam = activeMatchConfig.teams.find((t) => t.controller === 'human');
              const humanStat = summary.teamStats.find((t) => t.teamId === humanTeam?.id);
              const humanCount = activeMatchConfig.teams.filter((t) => t.controller === 'human').length;
              const cpu = activeMatchConfig.teams.find((t) => t.controller !== 'human');
              const activity = humanTeam
                ? {
                    mode: activeMatchConfig.isDailyChallenge
                      ? 'daily'
                      : humanCount >= 2
                        ? 'local_multiplayer'
                        : 'vs_cpu',
                    outcome: (summary.isDraw
                      ? 'draw'
                      : summary.winnerTeamId === humanTeam.id
                        ? 'win'
                        : 'loss') as 'win' | 'loss' | 'draw',
                    turns: summary.totalTurns,
                    damage: Math.round(humanStat?.totalDamageDealt ?? 0),
                    kos: humanStat?.kos ?? 0,
                    biome: activeMatchConfig.biome,
                    team: humanTeam.members.map((m) => m.skinId),
                    opponent: humanCount >= 2 ? 'local' : cpu?.controller,
                  }
                : undefined;
              void client.reportBalanceTelemetry({ weapons, skins, activity });
            }
          }
          victoryTimeoutRef.current = window.setTimeout(() => {
            victoryTimeoutRef.current = null;
            const pid = useOnlineStore.getState().inOnlineMatch
              ? useOnlineStore.getState().playerId
              : null;
            finishMatch(summary, pid);
          }, 2000);
        }
      },
      onEvent: (ev) => {
        renderer.handleEngineEvent(ev);
        soundEngine.handleEngineEvent(ev);
        tutorialDirector?.onEvent(ev);
        if (ev.type === 'weather_change') {
          soundEngine.setBiomeAmbient(activeMatchConfig.biome, engine.weather, engine.timeOfDay);
        }
        // Live mid-match achievement toasts (offline / human matches)
        if (!activeMatchConfig.tutorial && !activeMatchConfig.demoMode && !useOnlineStore.getState().inOnlineMatch) {
          const liveId =
            ev.type === 'girder_place'
              ? 'girder_builder'
              : ev.type === 'holy_choir'
                ? 'holy_pokeball'
                : ev.type === 'hyper_beam_fire'
                  ? 'hyper_beam_blast'
                  : null;
          // Only the player's own shots unlock achievements (never the CPU's).
          // These events only happen mid-match, after the engine below is initialized.
          if (liveId && engine.getActiveTeam()?.controller === 'human') {
            useGameStore.getState().triggerLiveAchievement(liveId);
          }
        }
      },
      onTerrainRegionDirty: (rect, applyScorch) => {
        if (document.hidden) {
          if (pendingHiddenDirtyRects.length < 160) {
            pendingHiddenDirtyRects.push({ rect, scorch: Boolean(applyScorch) });
          } else {
            terrainNeedsFullRebuild = true;
          }
        } else {
          renderer.handleTerrainRegionDirty(engine.terrain, rect, Boolean(applyScorch));
        }
      },
      onTerrainChunkDetached: (chunk) => {
        renderer.handleTerrainChunkDetached(chunk);
      },
      onTerrainChunkLanded: (chunk, rewelded) => {
        renderer.handleTerrainChunkLanded(chunk, rewelded);
      },
    });

    engine.camera.shakeScale = initStore.screenShake;
    const initCos = initStore.trainerProfile.cosmetics ?? DEFAULT_COSMETICS;
    renderer.overheadMode = initStore.overheadMode;
    renderer.tombstoneStyle = initCos.tombstoneStyle;
    renderer.shotTrailStyle = initCos.shotTrailStyle;
    engineRef.current = engine;
    const isFreshLocalMatch =
      !useOnlineStore.getState().inOnlineMatch &&
      !initStore.pendingResumeSave &&
      !activeMatchConfig.tutorial &&
      !activeMatchConfig.demoMode;
    setShowIntro(isFreshLocalMatch);
    setIntroTimeOfDay(engine.timeOfDay);
    soundEngine.setBiomeAmbient(activeMatchConfig.biome, engine.weather, engine.timeOfDay);
    if (!activeMatchConfig.demoMode && !initStore.pendingResumeSave) {
      soundEngine.playMatchStart();
    }
    if (initStore.pendingResumeSave && !useOnlineStore.getState().inOnlineMatch) {
      engine.restoreLocalSaveState(initStore.pendingResumeSave);
      renderer.syncTerrain(engine);
      initStore.clearPendingResumeSave();
    }
    if (isTutorial) tutorialDirector = createTutorialDirector(engine);
    const onlineState = useOnlineStore.getState();
    const isOnline = onlineState.inOnlineMatch;
    const localPlayerId = isOnline ? onlineState.playerId : null;
    const onlineClient = isOnline ? getLoadedOnlineClient() : null;

    let pendingHiddenDirtyRects: {
      rect: { minX: number; minY: number; maxX: number; maxY: number };
      scorch: boolean;
    }[] = [];
    let terrainNeedsFullRebuild = false;
    let lastResyncRequestAt = 0;
    let resyncInFlight = false;

    if (isOnline && onlineClient) {
      engine.setRemoteControlled(true, localPlayerId);
      const initPayload = onlineState.matchInit;
      if (initPayload) {
        const targetTv = initPayload.terrainVersion ?? initPayload.carveHistory.length;
        if (initPayload.terrainRle && initPayload.terrainRle.length > 0) {
          engine.applyFullTerrainRle(initPayload.terrainRle, targetTv);
        } else {
          engine.terrainVersion = targetTv;
          for (const op of initPayload.carveHistory) {
            engine.applyCarveOp(op, false);
          }
          engine.terrainVersion = targetTv;
        }
        renderer.syncTerrain(engine);
        engine.applyNetworkSnapshot(initPayload.snapshot);
      } else {
        renderer.syncTerrain(engine);
      }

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
          if (
            typeof serverTv === 'number' &&
            serverTv > engine.terrainVersion + 1 &&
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
            if (pendingHiddenDirtyRects.length < 160) {
              pendingHiddenDirtyRects.push({ rect, scorch: op.kind !== 'weld' });
            } else {
              terrainNeedsFullRebuild = true;
            }
          }
        },
        onMapPing: (ping) => {
          const muted = useOnlineStore.getState().mutedPlayerIds;
          if (ping.senderId && muted.includes(ping.senderId)) return;
          pingsRef.current = [...pingsRef.current.slice(-5), ping];
        },
      });
    } else {
      renderer.syncTerrain(engine);
      setHud(engine.getHudSnapshot());
    }

    const canControlNow = () => engine.canPlayerControl(localPlayerId);
    const sendOrSetInput = (patch: Partial<InputState>) => {
      if (isOnline && onlineClient) {
        if (canControlNow()) {
          // Client-side local prediction + lag-proof shot power!
          let wirePatch = patch;
          if (patch.fireJustReleased && patch.firePower === undefined) {
            const w = engine.getActiveWorm();
            if (w && w.isCharging && Number.isFinite(w.chargeRatio)) {
              wirePatch = { ...patch, firePower: Math.max(0.05, Math.min(1, w.chargeRatio)) };
            }
          }
          engine.setInput(wirePatch);
          onlineClient.sendInput(wirePatch);
        }
      } else {
        engine.setInput(patch);
      }
    };
    const sendOrResetInputs = (cancelCharge: boolean) => {
      if (isOnline && onlineClient) {
        engine.resetInputs(cancelCharge);
        if (cancelCharge) {
          onlineClient.sendInput({ cancelCharge: true });
        } else {
          onlineClient.sendInput({
            left: false,
            right: false,
            up: false,
            down: false,
            fireHeld: false,
          });
        }
      } else {
        engine.resetInputs(cancelCharge);
      }
    };

    // Cached viewport, DPR (adaptive!), canvas rect, and minimap context (zero layout thrash!)
    // The canvas' own CSS box is the source of truth (works with mobile toolbars, iPad split view,
    // foldables changing posture, desktop zoom and DPR changes when dragging between monitors).
    const measureCanvas = () => {
      const r = canvas.getBoundingClientRect();
      return {
        rect: r,
        w: Math.max(1, Math.round(r.width || window.innerWidth)),
        h: Math.max(1, Math.round(r.height || window.innerHeight)),
      };
    };
    const initial = measureCanvas();
    let logicalW = initial.w;
    let logicalH = initial.h;
    // Resolution follows the graphics preset: High = native Retina/4K, Medium = 1.5x, Low = below 1x.
    // It only backs off if FPS stays under 40, and climbs back when the device keeps up.
    const qualityTargetDpr = () =>
      targetDprFor(useGameStore.getState().particleQuality, window.devicePixelRatio || 1);
    let appliedQuality = useGameStore.getState().particleQuality;
    let targetHighDpr = qualityTargetDpr();
    let dynamicDprCap = targetHighDpr;
    let dpr = dynamicDprCap;
    let canvasRect = initial.rect;
    const computeMinimapVisible = (w: number, h: number) => w >= 640 && h > 520;
    let minimapVisible = computeMinimapVisible(logicalW, logicalH);
    let cachedMinimapCtx: CanvasRenderingContext2D | null = null;
    let minimapAccum = 0;

    const resize = (renderNow: boolean = true) => {
      const m = measureCanvas();
      logicalW = m.w;
      logicalH = m.h;
      const qual = useGameStore.getState().particleQuality;
      targetHighDpr = qualityTargetDpr();
      if (qual !== appliedQuality) {
        // Preset changed in Settings: start again from the new preset's resolution
        appliedQuality = qual;
        dynamicDprCap = targetHighDpr;
      }
      dpr = Math.min(dynamicDprCap, targetHighDpr);
      // Hard cap on backing-store pixels (4K max; iOS Safari kills canvases above ~16.7M px)
      const pixelBudgetDpr = Math.sqrt(qualityProfile(qual).maxPixels / (logicalW * logicalH));
      dpr = Math.max(0.5, Math.min(dpr, pixelBudgetDpr));
      const nextW = Math.round(logicalW * dpr);
      const nextH = Math.round(logicalH * dpr);
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;
      canvasRect = m.rect;
      minimapVisible = computeMinimapVisible(logicalW, logicalH);
      engine.camera.setViewport(logicalW, logicalH);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (renderNow) {
        renderer.render(ctx, engine, 0, logicalW, logicalH);
      }
    };
    resize(true);

    let resizeRaf = 0;
    const scheduleResize = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        resize();
      });
    };
    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', scheduleResize);
    window.visualViewport?.addEventListener('resize', scheduleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleResize) : null;
    resizeObserver?.observe(canvas);
    const unsubQuality = useGameStore.subscribe((st, prev) => {
      if (st.particleQuality !== prev.particleQuality) scheduleResize();
    });

    // Prevent stuck keys AND safely cancel charging on blur/tab switch (never auto-fire online!)
    const handleWindowBlur = () => {
      sendOrResetInputs(true);
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        sendOrResetInputs(true);
        soundEngine.suspend();
      } else {
        if (terrainNeedsFullRebuild) {
          terrainNeedsFullRebuild = false;
          pendingHiddenDirtyRects = [];
          renderer.syncTerrain(engine);
        }
        // Flush HUD once on tab return (while hidden, React HUD updates were paused!)
        setHud(engine.getHudSnapshot());
        const s = useGameStore.getState();
        if (!s.pauseOpen && !s.typeChartOpen) {
          soundEngine.resume();
        }
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    let audioUnlockedOnce = false;
    const ensureAudioUnlocked = () => {
      if (!audioUnlockedOnce) {
        audioUnlockedOnce = true;
        soundEngine.unlock();
        musicSequencer.notifyUserGesture();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableEventTarget(e.target)) {
        if (e.key === 'Escape') {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      ensureAudioUnlocked();
      const store = useGameStore.getState();
      const bindings = store.keyBindings;
      const modalOpen = store.pauseOpen || store.arsenalOpen || store.typeChartOpen;

      if (e.key === 'Escape') {
        if (store.photoMode) {
          store.setPhotoMode(false);
        } else if (store.arsenalOpen) {
          store.setArsenalOpen(false);
        } else if (store.typeChartOpen) {
          store.setTypeChartOpen(false);
        } else {
          store.setPauseOpen(!store.pauseOpen);
        }
        return;
      }

      if (matchesActionKey(e.code, 'photoMode', bindings) && !isOnline && !modalOpen) {
        e.preventDefault();
        if (!e.repeat) store.setPhotoMode(!store.photoMode);
        return;
      }

      if (store.photoMode) return;

      if (matchesActionKey(e.code, 'arsenal', bindings)) {
        if (store.pauseOpen || store.typeChartOpen) return;
        e.preventDefault();
        if (store.arsenalOpen) store.setArsenalOpen(false);
        else if (canControlNow()) store.setArsenalOpen(true);
        return;
      }

      if (modalOpen) return;

      const code = e.code;
      const activeTeamNow = engine.getActiveTeam();
      if (activeTeamNow?.selectedWeapon === 'rock_girder') {
        if (code === 'BracketLeft' || code === 'Comma') {
          e.preventDefault();
          engine.rotateGirder(-Math.PI / 12);
          return;
        }
        if (code === 'BracketRight' || code === 'Period') {
          e.preventDefault();
          engine.rotateGirder(Math.PI / 12);
          return;
        }
      }

      if (matchesActionKey(code, 'moveLeft', bindings)) {
        e.preventDefault();
        if (!e.repeat) sendOrSetInput({ left: true });
      } else if (matchesActionKey(code, 'moveRight', bindings)) {
        e.preventDefault();
        if (!e.repeat) sendOrSetInput({ right: true });
      } else if (matchesActionKey(code, 'aimUp', bindings)) {
        e.preventDefault();
        if (!e.repeat) sendOrSetInput({ up: true });
      } else if (matchesActionKey(code, 'aimDown', bindings)) {
        e.preventDefault();
        if (!e.repeat) sendOrSetInput({ down: true });
      } else if (matchesActionKey(code, 'fire', bindings)) {
        e.preventDefault();
        if (!e.repeat) {
          if (store.chargeMode === 'toggle' && engine.turnMachine.phase === 'CHARGING') {
            sendOrSetInput({ fireHeld: false, fireJustReleased: true });
          } else {
            sendOrSetInput({ fireJustPressed: true, fireHeld: true });
          }
        }
      } else if (matchesActionKey(code, 'jumpForward', bindings)) {
        e.preventDefault();
        if (!e.repeat) sendOrSetInput({ jumpForward: true });
      } else if (matchesActionKey(code, 'jumpBack', bindings)) {
        e.preventDefault();
        if (!e.repeat) sendOrSetInput({ jumpBack: true });
      } else if (matchesActionKey(code, 'centerCamera', bindings)) {
        engine.centerCameraOnActiveWorm();
      } else if (matchesActionKey(code, 'repeatShot', bindings) && !isOnline) {
        if (!e.repeat) engine.repeatLastShot();
      } else if (code === 'KeyQ' && canControlNow()) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('pokeworms:toggle-favorites'));
      } else if (/^Digit[1-9]$/.test(code)) {
        if (canControlNow()) {
          const num = Number(code.slice(5));
          const selDef = activeTeamNow ? getWeaponById(activeTeamNow.selectedWeapon) : null;
          if (selDef?.configurableFuse && num <= 5) {
            if (isOnline && onlineClient) onlineClient.sendSetFuse(num);
            else engine.setGrenadeFuse(num, false);
          } else {
            // Keys 1-9 quick-select weapons (favorites first, then standard arsenal)
            const favs = store.favoriteWeapons;
            const orderedIds = [
              ...favs,
              ...WEAPONS.map((w) => w.id).filter((id) => !favs.includes(id)),
            ];
            const pickedId = orderedIds[num - 1];
            if (pickedId) {
              if (isOnline && onlineClient) onlineClient.sendSelectWeapon(pickedId);
              else engine.selectWeapon(pickedId, false);
            }
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isEditableEventTarget(e.target)) return;
      const storeUp = useGameStore.getState();
      const bindings = storeUp.keyBindings;
      const code = e.code;
      if (matchesActionKey(code, 'moveLeft', bindings)) {
        sendOrSetInput({ left: false });
      } else if (matchesActionKey(code, 'moveRight', bindings)) {
        sendOrSetInput({ right: false });
      } else if (matchesActionKey(code, 'aimUp', bindings)) {
        sendOrSetInput({ up: false });
      } else if (matchesActionKey(code, 'aimDown', bindings)) {
        sendOrSetInput({ down: false });
      } else if (matchesActionKey(code, 'fire', bindings)) {
        if (storeUp.chargeMode !== 'toggle') {
          sendOrSetInput({ fireHeld: false, fireJustReleased: true });
        }
      }
    };

    let isDragging = false;
    let lastMouseX = 0;
    let lastMouseY = 0;

    // Touch devices fire "compatibility" mouse events after a tap: ignore them so a tap
    // never triggers the target click twice (teleport / thunder) or starts a ghost drag.
    let lastTouchAt = -Infinity;
    const isSyntheticMouse = () => performance.now() - lastTouchAt < 800;

    const onMouseDown = (e: MouseEvent) => {
      if (isSyntheticMouse()) return;
      ensureAudioUnlocked();

      const store = useGameStore.getState();
      if (store.pauseOpen || store.arsenalOpen || store.typeChartOpen) return;

      const worldPt = engine.camera.screenToWorld(
        e.clientX - canvasRect.left,
        e.clientY - canvasRect.top,
      );

      // Middle click or Alt+Click drops a tactical teammate ping in Online matches!
      if (isOnline && onlineClient && (e.button === 1 || (e.button === 0 && e.altKey))) {
        e.preventDefault();
        onlineClient.sendMapPing(worldPt.x, worldPt.y);
        return;
      }

      if (e.button !== 0) return;

      const activeTeam = engine.getActiveTeam();
      if (
        activeTeam &&
        canControlNow() &&
        engine.turnMachine.phase === 'PLAYER_CONTROL' &&
        getWeaponById(activeTeam.selectedWeapon).requiresTargetClick
      ) {
        engine.usingKeyboardTarget = false;
        if (isOnline && onlineClient) {
          onlineClient.sendMapClick(worldPt.x, worldPt.y, engine.girderAngle);
          return;
        }
        if (engine.handleMapClick(worldPt.x, worldPt.y, false)) {
          return;
        }
      }

      isDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (isSyntheticMouse()) return;
      const worldPt = engine.camera.screenToWorld(
        e.clientX - canvasRect.left,
        e.clientY - canvasRect.top,
      );
      renderer.hoverWorldX = worldPt.x;
      renderer.hoverWorldY = worldPt.y;
      if (engine.usingKeyboardTarget && !isDragging) {
        engine.usingKeyboardTarget = false;
      }

      if (isDragging) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        engine.camera.panByScreenDelta(dx, dy);
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
      } else if (e.shiftKey && canControlNow()) {
        engine.aimTowardWorldPoint(worldPt.x, worldPt.y);
        if (isOnline && onlineClient) onlineClient.sendAim(worldPt.x, worldPt.y);
      }
    };

    const onMouseUp = () => {
      isDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      engine.camera.adjustZoom(e.deltaY < 0 ? 0.1 : -0.1);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      const store = useGameStore.getState();
      if (store.pauseOpen || store.typeChartOpen) return;
      if (canControlNow()) {
        store.setArsenalOpen(!store.arsenalOpen);
      }
    };

    // Touch camera pan (1 finger), tap targeting (Thunder/Teleport), & pinch-zoom (2 fingers)
    let touchPanning = false;
    let touchMovedDist = 0;
    let lastTouchX = 0;
    let lastTouchY = 0;
    let lastPinchDist = 0;

    const onTouchStart = (e: TouchEvent) => {
      lastTouchAt = performance.now();
      ensureAudioUnlocked();
      const store = useGameStore.getState();
      if (store.pauseOpen || store.arsenalOpen || store.typeChartOpen) return;
      if (e.touches.length === 1) {
        touchPanning = true;
        touchMovedDist = 0;
        lastTouchX = e.touches[0].clientX;
        lastTouchY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        touchPanning = false;
        lastPinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && touchPanning) {
        const tx = e.touches[0].clientX;
        const ty = e.touches[0].clientY;
        const dx = tx - lastTouchX;
        const dy = ty - lastTouchY;
        touchMovedDist += Math.hypot(dx, dy);
        engine.camera.panByScreenDelta(dx, dy);
        lastTouchX = tx;
        lastTouchY = ty;
        e.preventDefault();
      } else if (e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
        if (lastPinchDist > 0) {
          const delta = (dist - lastPinchDist) * 0.004;
          engine.camera.adjustZoom(delta);
        }
        lastPinchDist = dist;
        e.preventDefault();
      }
    };

    const onTouchCancel = () => {
      lastTouchAt = performance.now();
      touchPanning = false;
      lastPinchDist = 0;
    };

    const onTouchEnd = (e: TouchEvent) => {
      lastTouchAt = performance.now();
      if (touchPanning && touchMovedDist < 12 && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        const activeTeam = engine.getActiveTeam();
        if (
          activeTeam &&
          canControlNow() &&
          engine.turnMachine.phase === 'PLAYER_CONTROL' &&
          getWeaponById(activeTeam.selectedWeapon).requiresTargetClick
        ) {
          const worldPt = engine.camera.screenToWorld(
            t.clientX - canvasRect.left,
            t.clientY - canvasRect.top,
          );
          engine.usingKeyboardTarget = false;
          if (isOnline && onlineClient) onlineClient.sendMapClick(worldPt.x, worldPt.y, engine.girderAngle);
          else engine.handleMapClick(worldPt.x, worldPt.y, false);
        }
      }
      if (e.touches.length === 0) {
        touchPanning = false;
        lastPinchDist = 0;
      } else if (e.touches.length === 1) {
        // Pinch ended with one finger still down: keep panning from it without jumping
        touchPanning = true;
        touchMovedDist = 999;
        lastTouchX = e.touches[0].clientX;
        lastTouchY = e.touches[0].clientY;
        lastPinchDist = 0;
      }
    };

    const onDblClick = () => {
      engine.centerCameraOnActiveWorm();
    };

    const detachAllListeners = () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeObserver?.disconnect();
      unsubQuality();
      window.removeEventListener('resize', scheduleResize);
      window.removeEventListener('orientationchange', scheduleResize);
      window.visualViewport?.removeEventListener('resize', scheduleResize);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('dblclick', onDblClick);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchCancel);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('dblclick', onDblClick);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });
    canvas.addEventListener('touchcancel', onTouchCancel, { passive: true });

    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsRawAccum = 0;
    let lowFpsStreak = 0;
    let highFpsStreak = 0;
    let dprDownscaleCount = 0;
    let dprUpscaleAllowedAt = 0;
    const gamepadPoller = new GamepadPoller();
    let gamepadWasInModal = false;
    let gamepadWasActive = false;
    let consecutiveLoopErrors = 0;

    let wasRotateBlocked = false;
    let lastHeartbeatAt = 0;
    const frame = (now: number) => {
      try {
        const rawDt = Math.max(0, (now - lastTime) / 1000);
        const dt = Math.min(0.06, rawDt);
        lastTime = now;

        const store = useGameStore.getState();
        // Phones in portrait see the "rotate your device" screen: freeze local matches meanwhile
        const rotateBlocked = isPhonePortrait();
        if (rotateBlocked && !wasRotateBlocked) sendOrResetInputs(true);
        wasRotateBlocked = rotateBlocked;
        const pausedNow = isOnline
          ? document.hidden
          : store.pauseOpen || store.typeChartOpen || store.photoMode || document.hidden || rotateBlocked;
        engine.paused = pausedNow;

        // Photo mode: keep camera pan/zoom & filter rendering alive while physics stays frozen
        if (store.photoMode && !document.hidden) {
          const gpPhoto = gamepadPoller.poll();
          if (gpPhoto?.pausePressed || gpPhoto?.cancelPressed) {
            store.setPhotoMode(false);
          }
          engine.camera.update(dt);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderer.render(ctx, engine, 0, logicalW, logicalH);
          rafId = requestAnimationFrame(frame);
          return;
        }

        // Poll Gamepad controller (preserves toggle-button edge state so Start/Y never flicker!)
        if (pausedNow || store.arsenalOpen) {
          gamepadWasInModal = true;
          if (gamepadWasActive) {
            gamepadWasActive = false;
            gamepadPoller.reset(false);
            sendOrResetInputs(true);
          }
          const gpModal = gamepadPoller.poll();
          if (gpModal) {
            if (store.arsenalOpen) {
              if (gpModal.toggleArsenal || gpModal.pausePressed || gpModal.cancelPressed) {
                store.setArsenalOpen(false);
              } else if (gpModal.navLeft) {
                window.dispatchEvent(new CustomEvent('pokeworms:gp-arsenal-nav', { detail: 'left' }));
              } else if (gpModal.navRight) {
                window.dispatchEvent(new CustomEvent('pokeworms:gp-arsenal-nav', { detail: 'right' }));
              } else if (gpModal.navUp) {
                window.dispatchEvent(new CustomEvent('pokeworms:gp-arsenal-nav', { detail: 'up' }));
              } else if (gpModal.navDown) {
                window.dispatchEvent(new CustomEvent('pokeworms:gp-arsenal-nav', { detail: 'down' }));
              } else if (gpModal.confirmPressed) {
                window.dispatchEvent(new CustomEvent('pokeworms:gp-arsenal-nav', { detail: 'confirm' }));
              }
            } else if (store.typeChartOpen) {
              if (gpModal.pausePressed || gpModal.cancelPressed) {
                store.setTypeChartOpen(false);
              }
            } else if (store.pauseOpen) {
              if (gpModal.pausePressed || gpModal.cancelPressed) {
                store.setPauseOpen(false);
              }
            }
          }
        } else {
          const gp = gamepadPoller.poll();
          if (gamepadWasInModal) {
            // First frame after a menu/modal closed: the button that closed it (B = jump,
            // A = fire, Start…) is still held. This poll only primes edge detection so it
            // can never leak into the match as a jump or a shot.
            gamepadWasInModal = false;
          } else if (gp) {
            if (gp.pausePressed) {
              sendOrResetInputs(true);
              store.setPauseOpen(true);
            } else {
              const anyGp =
                gp.left || gp.right || gp.up || gp.down || gp.fireHeld || gp.fireJustPressed || gp.fireJustReleased || gp.jumpForward || gp.jumpBack;
              if (anyGp || gamepadWasActive) {
                gamepadWasActive = anyGp;
                sendOrSetInput({
                  left: gp.left,
                  right: gp.right,
                  up: gp.up,
                  down: gp.down,
                  fireHeld: gp.fireHeld,
                  fireJustPressed: gp.fireJustPressed,
                  fireJustReleased: gp.fireJustReleased,
                  jumpForward: gp.jumpForward,
                  jumpBack: gp.jumpBack,
                });
              }
              if (gp.toggleArsenal && canControlNow()) {
                sendOrResetInputs(true);
                store.setArsenalOpen(true);
              }
              if (gp.centerCamera) engine.centerCameraOnActiveWorm();
              if (gp.repeatShot && !isOnline) engine.repeatLastShot();
            }
          }
        }

        if (!pausedNow) {
          // Drain queued hidden-tab dirty rects smoothly (max 16/frame instead of 120 in one spike!)
          if (pendingHiddenDirtyRects.length > 0) {
            const batch = Math.min(16, pendingHiddenDirtyRects.length);
            for (let i = 0; i < batch; i++) {
              const item = pendingHiddenDirtyRects.shift()!;
              renderer.handleTerrainRegionDirty(engine.terrain, item.rect, item.scorch);
            }
          }
          engine.tick(dt);
          tutorialDirector?.onFrame();
          // Positional stereo listener + final-5s tension music + low-HP heartbeat!
          soundEngine.setListenerContext(engine.camera.x, logicalW / Math.max(0.4, engine.camera.zoom));
          const isUrgent =
            (engine.turnMachine.phase === 'PLAYER_CONTROL' || engine.turnMachine.phase === 'CHARGING') &&
            engine.turnMachine.turnTimer <= 5 &&
            engine.turnMachine.turnTimer > 0;
          musicSequencer.setUrgency(isUrgent);
          const actW = engine.getActiveWorm();
          if (
            actW &&
            actW.alive &&
            actW.hp > 0 &&
            actW.hp <= 28 &&
            engine.turnMachine.phase === 'PLAYER_CONTROL' &&
            !engine.isActiveWormAI() &&
            now - lastHeartbeatAt > 1100
          ) {
            lastHeartbeatAt = now;
            soundEngine.playLowHealthHeartbeat();
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderer.render(ctx, engine, dt, logicalW, logicalH);

          // Render teammate tactical pings on top of world canvas (uses local clock!)
          if (isOnline && pingsRef.current.length > 0) {
            const nowMs = Date.now();
            let writeIdx = 0;
            for (let i = 0; i < pingsRef.current.length; i++) {
              const p = pingsRef.current[i];
              const refTs = p.receivedAt ?? p.timestamp;
              if (nowMs - refTs < 3500) {
                pingsRef.current[writeIdx++] = p;
              }
            }
            pingsRef.current.length = writeIdx;

            if (writeIdx > 0) {
              ctx.save();
              ctx.font = '900 11px ui-rounded, sans-serif';
              ctx.textAlign = 'center';
              for (let i = 0; i < writeIdx; i++) {
                const ping = pingsRef.current[i];
                const age = (nowMs - (ping.receivedAt ?? ping.timestamp)) / 1000;
                const alpha = Math.max(0, 1 - age / 3.5);
                const screenX =
                  (ping.x - engine.camera.x) * engine.camera.zoom + logicalW * 0.5;
                const screenY =
                  (ping.y - engine.camera.y) * engine.camera.zoom + logicalH * 0.5;
                const pulse = 14 + ((age * 38) % 26);

                ctx.globalAlpha = alpha;
                ctx.strokeStyle = ping.color;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(screenX, screenY, pulse, 0, Math.PI * 2);
                ctx.stroke();

                const text = ping.label
                  ? `${ping.label} · ${ping.playerName}`
                  : `PING: ${ping.playerName}`;
                const pillW = Math.max(88, Math.min(200, ctx.measureText(text).width + 18));
                ctx.fillStyle = '#0F172A';
                ctx.beginPath();
                ctx.roundRect(screenX - pillW * 0.5, screenY - 34, pillW, 18, 6);
                ctx.fill();
                ctx.fillStyle = '#FACC15';
                ctx.fillText(text, screenX, screenY - 21);
              }
              ctx.restore();
            }
          }

          // Throttled minimap (~12 Hz) using cached context & visibility flag (zero layout thrash!)
          minimapAccum += dt;
          if (minimapVisible && minimapAccum >= 0.08) {
            minimapAccum = 0;
            const miniCanvas = minimapRef.current;
            if (miniCanvas) {
              if (!cachedMinimapCtx || cachedMinimapCtx.canvas !== miniCanvas) {
                cachedMinimapCtx = miniCanvas.getContext('2d', { alpha: false });
              }
              if (cachedMinimapCtx) {
                renderer.renderMinimap(cachedMinimapCtx, engine);
              }
            }
          }

          // Accurate raw-dt FPS meter + bidirectional dynamic DPR scaling!
          fpsFrames++;
          fpsRawAccum += rawDt;
          if (fpsRawAccum >= 0.5) {
            const fps = Math.round(fpsFrames / fpsRawAccum);
            if (fpsRef.current) {
              fpsRef.current.textContent = `${fps} FPS`;
            }
            // Adaptive DPR backoff (x0.75 steps) only if FPS stays under 40, never below the Low floor
            const dprFloor = Math.min(targetHighDpr, 0.75);
            if (fps < 40 && dynamicDprCap > dprFloor + 0.01) {
              lowFpsStreak++;
              highFpsStreak = 0;
              if (lowFpsStreak >= 4) {
                dynamicDprCap = Math.max(dprFloor, Math.round(dynamicDprCap * 0.75 * 100) / 100);
                dprDownscaleCount++;
                const backoffMs = Math.min(180_000, 30_000 * Math.pow(2, Math.min(3, dprDownscaleCount - 1)));
                dprUpscaleAllowedAt = performance.now() + backoffMs;
                lowFpsStreak = 0;
                resize(false);
              }
            } else if (
              fps >= 58 &&
              dynamicDprCap < targetHighDpr &&
              dprDownscaleCount < 3 &&
              performance.now() >= dprUpscaleAllowedAt
            ) {
              highFpsStreak++;
              lowFpsStreak = 0;
              if (highFpsStreak >= 12) {
                dynamicDprCap = targetHighDpr;
                highFpsStreak = 0;
                resize(false);
              }
            } else {
              lowFpsStreak = 0;
              highFpsStreak = 0;
            }
            fpsFrames = 0;
            fpsRawAccum = 0;
          }
        }

        consecutiveLoopErrors = 0;
        rafId = requestAnimationFrame(frame);
      } catch (err) {
        consecutiveLoopErrors += 1;
        console.error('Game loop exception:', err);
        reportClientError('game.loop', err, true, engine.turnMachine.getTransitionLog());
        if (consecutiveLoopErrors <= 2) {
          // Recover gracefully from a single transient frame exception before aborting the match!
          rafId = requestAnimationFrame(frame);
          return;
        }
        detachAllListeners();
        if (isOnline) {
          // Leave online room cleanly so server immediately hands over to CPU instead of leaving player AFK!
          void useOnlineStore.getState().leaveOnlineSession();
        }
        setLoopError(err instanceof Error ? err.message : 'Error en el bucle del juego');
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      soundEngine.stopBiomeAmbient();
      musicSequencer.setUrgency(false);
      renderer.dispose();
      if (isOnline && onlineClient) {
        onlineClient.setMatchHandlers({});
      }
      if (victoryTimeoutRef.current !== null) {
        window.clearTimeout(victoryTimeoutRef.current);
        victoryTimeoutRef.current = null;
      }
      detachAllListeners();
      tutorialDirector?.dispose();
    };
  }, [activeMatchConfig, matchRunId, setHud, finishMatch]);

  useEffect(() => {
    rendererRef.current?.particles.setQuality(particleQuality);
  }, [particleQuality]);

  const handleSelectWeapon = useCallback(
    (id: WeaponId) => {
      soundEngine.playWeaponSelect();
      if (inOnlineMatch) getLoadedOnlineClient()?.sendSelectWeapon(id);
      else engineRef.current?.selectWeapon(id, false);
    },
    [inOnlineMatch],
  );

  const handleMinimapClick = useCallback((wx: number, wy: number) => {
    engineRef.current?.camera.jumpToWorldPoint(wx, wy);
  }, []);

  const handleCenterCamera = useCallback(() => {
    engineRef.current?.centerCameraOnActiveWorm();
  }, []);

  const handleSetFuse = useCallback(
    (s: number) => {
      if (inOnlineMatch) getLoadedOnlineClient()?.sendSetFuse(s);
      else engineRef.current?.setGrenadeFuse(s, false);
    },
    [inOnlineMatch],
  );

  const handleToggleAirstrikeDir = useCallback(() => {
    if (inOnlineMatch) getLoadedOnlineClient()?.sendToggleAirstrikeDir();
    else engineRef.current?.toggleAirstrikeDirection(false);
  }, [inOnlineMatch]);

  const handleRepeatLastShot = useCallback(() => {
    if (!inOnlineMatch) {
      engineRef.current?.repeatLastShot();
    }
  }, [inOnlineMatch]);

  const handleCapturePhoto = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    soundEngine.playUi('photo_shutter');
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `pokeworms-foto-${Date.now()}.png`;
    link.click();
  }, []);

  const handleTouchInput = useCallback(
    (patch: Partial<InputState>) => {
      if (inOnlineMatch) {
        let wirePatch = patch;
        if (patch.fireJustReleased && patch.firePower === undefined) {
          const w = engineRef.current?.getActiveWorm();
          if (w && w.isCharging && Number.isFinite(w.chargeRatio)) {
            wirePatch = { ...patch, firePower: Math.max(0.05, Math.min(1, w.chargeRatio)) };
          }
        }
        engineRef.current?.setInput(wirePatch);
        getLoadedOnlineClient()?.sendInput(wirePatch);
      } else {
        engineRef.current?.setInput(patch);
      }
    },
    [inOnlineMatch],
  );

  const handleResetInputs = useCallback(() => {
    if (inOnlineMatch) {
      engineRef.current?.resetInputs(false);
      getLoadedOnlineClient()?.sendInput({
        left: false,
        right: false,
        up: false,
        down: false,
        fireHeld: false,
      });
    } else {
      engineRef.current?.resetInputs(false);
    }
  }, [inOnlineMatch]);

  const handleGetEmoteTarget = useCallback(() => {
    const r = rendererRef.current;
    const e = engineRef.current;
    if (
      r &&
      r.hoverWorldX !== null &&
      r.hoverWorldY !== null &&
      Number.isFinite(r.hoverWorldX) &&
      Number.isFinite(r.hoverWorldY) &&
      r.hoverWorldX > 0
    ) {
      return { x: r.hoverWorldX, y: r.hoverWorldY };
    }
    const w = e?.getActiveWorm();
    if (w) return { x: w.x, y: w.y };
    return undefined;
  }, []);

  const handleRotateGirder = useCallback((deltaRad: number) => {
    engineRef.current?.rotateGirder(deltaRad);
  }, []);

  const handleCloseArsenal = useCallback(() => {
    setArsenalOpen(false);
  }, [setArsenalOpen]);

  const handleClosePause = useCallback(() => {
    setPauseOpen(false);
  }, [setPauseOpen]);

  const unlockAllTurn1 = Boolean(
    getSchemeById(activeMatchConfig?.scheme).unlockAllTurn1,
  );

  if (loopError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-950 p-6">
        <div className="max-w-md w-full bg-slate-900 p-6 rounded-2xl comic-border text-center space-y-4">
          <h1 className="text-2xl font-black text-rose-400">
            Error de simulación
          </h1>
          <p className="text-sm text-slate-300">{loopError}</p>
          <button
            type="button"
            onClick={() => {
              setLoopError(null);
              void useOnlineStore.getState().leaveOnlineSession();
              returnToMenu();
            }}
            className="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
          >
            Volver al Menú
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      <canvas ref={canvasRef} data-game-canvas="" className="w-full h-full block touch-none" />

      <MatchHudLayer
        minimapRef={minimapRef}
        fpsRef={fpsRef}
        inOnlineMatch={inOnlineMatch}
        unlockAllTurn1={unlockAllTurn1}
        onMinimapClick={handleMinimapClick}
        onCenterCamera={handleCenterCamera}
        onSetFuse={handleSetFuse}
        onToggleAirstrikeDir={handleToggleAirstrikeDir}
        onRepeatLastShot={!inOnlineMatch ? handleRepeatLastShot : undefined}
        onCapturePhoto={!inOnlineMatch ? handleCapturePhoto : undefined}
        onRotateGirder={handleRotateGirder}
        onTouchInput={handleTouchInput}
        onResetInputs={handleResetInputs}
        onSelectWeapon={handleSelectWeapon}
        onGetEmoteTarget={handleGetEmoteTarget}
        onCloseArsenal={handleCloseArsenal}
      />

      {showIntro && activeMatchConfig && (
        <MatchIntroOverlay
          config={activeMatchConfig}
          timeOfDay={introTimeOfDay}
          onComplete={() => setShowIntro(false)}
        />
      )}

      <Suspense fallback={null}>
        {activeMatchConfig?.tutorial && <TutorialOverlay />}

        {pauseOpen && (
          <PauseModal
            open={pauseOpen}
            onClose={handleClosePause}
            inMatch={true}
          />
        )}
      </Suspense>
    </div>
  );
}

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const activeMatchConfig = useGameStore((s) => s.activeMatchConfig);
  const lastSummary = useGameStore((s) => s.lastSummary);
  const typeChartOpen = useGameStore((s) => s.typeChartOpen);
  const achievementsOpen = useGameStore((s) => s.achievementsOpen);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setAchievementsOpen = useGameStore((s) => s.setAchievementsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);

  // Switch mastered soundtrack tracks smoothly by screen, biome, Victory & Pokédex!
  useEffect(() => {
    if (typeChartOpen && screen !== 'playing') {
      musicSequencer.setTrack('pokedex_theme');
    } else if (screen === 'playing') {
      musicSequencer.setTrack(getBattleTrackForBiome(activeMatchConfig?.biome));
    } else if (screen === 'victory') {
      musicSequencer.setTrack('victory_screen');
    } else if (screen === 'menu' || screen === 'setup' || screen === 'online') {
      musicSequencer.setTrack('main_menu');
    }
  }, [screen, activeMatchConfig?.biome, typeChartOpen]);

  useEffect(() => {
    const unlock = () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const [pendingInviteLink, setPendingInviteLink] = useState<{
    kind: 'room' | 'party';
    code: string;
  } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const roomCode = params.get('sala')?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const partyCode = params.get('grupo')?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (partyCode) return { kind: 'party', code: partyCode };
      if (roomCode) return { kind: 'room', code: roomCode };
    } catch {
      // ignore invalid URL environments
    }
    return null;
  });

  // Clean invite query params from URL without auto-joining (user confirms in modal first!)
  useEffect(() => {
    if (!pendingInviteLink) return;
    try {
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({}, '', cleanUrl);
    } catch {
      // ignore invalid URL environments
    }
  }, [pendingInviteLink]);

  // Preload lazy screens + online runtime during browser idle time
  useEffect(() => {
    const preload = () => {
      void import('./ui/MatchSetup');
      void import('./ui/OnlineHub');
      void import('./net/onlineClient');
      void import('./ui/VictoryScreen');
      void import('./ui/TypeChartModal');
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preload, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const tid = window.setTimeout(preload, 1800);
    return () => window.clearTimeout(tid);
  }, []);

  const handleCloseTypeChart = useCallback(
    () => setTypeChartOpen(false),
    [setTypeChartOpen],
  );
  const handleCloseAchievements = useCallback(
    () => setAchievementsOpen(false),
    [setAchievementsOpen],
  );
  const handleCloseSettings = useCallback(
    () => setSettingsOpen(false),
    [setSettingsOpen],
  );

  return (
    <ErrorBoundary>
      <main className="w-full h-full overflow-hidden bg-slate-950 text-slate-100">
        {screen === 'menu' && <MainMenu />}
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-slate-950 text-amber-300 font-black">
              Cargando PokéWorms...
            </div>
          }
        >
          {screen === 'setup' && <MatchSetup />}
          {screen === 'online' && <OnlineHub />}
          {screen === 'playing' && <MatchView />}
          {screen === 'victory' && lastSummary && (
            <VictoryScreen summary={lastSummary} />
          )}
        </Suspense>

        {/* Independent Suspense boundary so opening Pokédex never unmounts MatchView! */}
        {typeChartOpen && (
          <Suspense fallback={null}>
            <TypeChartModal open={typeChartOpen} onClose={handleCloseTypeChart} />
          </Suspense>
        )}

        <Suspense fallback={null}>
          {achievementsOpen && (
            <AchievementsModal
              open={achievementsOpen}
              onClose={handleCloseAchievements}
            />
          )}

          {settingsOpen && (
            <PauseModal
              open={settingsOpen}
              onClose={handleCloseSettings}
              inMatch={false}
            />
          )}
        </Suspense>

        {pendingInviteLink && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
            <div className="max-w-sm w-full bg-slate-900 rounded-2xl comic-border p-5 space-y-4 text-center">
              <h2 className="text-lg font-black text-amber-300">
                {pendingInviteLink.kind === 'party'
                  ? 'Invitación a Grupo Online'
                  : 'Invitación a Sala Online'}
              </h2>
              <p className="text-sm text-slate-200">
                ¿Quieres unirte {pendingInviteLink.kind === 'party' ? 'al grupo' : 'a la sala'} con código{' '}
                <span className="font-mono font-black text-sky-300">{pendingInviteLink.code}</span>?
              </p>
              <div className="flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingInviteLink(null)}
                  className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const link = pendingInviteLink;
                    setPendingInviteLink(null);
                    useGameStore.getState().setScreen('online');
                    void (async () => {
                      await getOnlineClient();
                      const online = useOnlineStore.getState();
                      await online.hydrateAccount();
                      if (link.kind === 'party') {
                        await online.joinPartyByCode(link.code);
                      } else {
                        await online.joinRoomByCode(link.code);
                      }
                    })();
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer"
                >
                  Entrar ahora
                </button>
              </div>
            </div>
          </div>
        )}

        <ToastContainer />
        <RotateDeviceOverlay />
      </main>
    </ErrorBoundary>
  );
}
