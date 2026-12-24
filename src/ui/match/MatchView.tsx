import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { POKEMON_SKINS } from '../../data/pokemonSkins';
import { getEffectiveCosmetics, hasMasteryStar, isShinyActive, TrainerProfile } from '../../data/progression';
import { getSchemeById } from '../../data/schemes';
import { WeaponId, WEAPONS } from '../../data/weapons';
import type { ShotReplayRecord } from '../../engine/ShotReplay';
import { GameEngine } from '../../engine/GameEngine';
import { warmUpTerrainCode } from '../../engine/terrain/warmUpTerrain';
import { type GamepadInputFrame, GamepadPoller, isEditableEventTarget } from '../../engine/InputManager';
import { saveLocalMatch, usesLocalSave } from '../../engine/MatchPersistence';
import { canSwitchWeapon } from '../../engine/TurnMachine';
import { InputState, TimeOfDay } from '../../engine/types';
import { reportClientError } from '../../net/errorReporter';
import { getLoadedOnlineClient } from '../../net/onlineRuntime';
import { MapPingPayload } from '../../net/protocol';
import { CanvasRenderer } from '../../renderer/CanvasRenderer';
import type { MatchGpuRenderer } from '../../renderer/gpu/MatchGpuRenderer';
import { assetLoader } from '../../renderer/AssetLoader';
import { spriteLoader } from '../../renderer/SpriteLoader';
import { adaptiveDprFloor, browserHasWebGpu, qualityProfile, targetDprFor, usesGpuCompositor } from '../../renderer/graphicsQuality';
import { AdaptiveResolution } from '../../renderer/adaptiveResolution';
import { createMatchFeedback, type MatchFeedback } from './matchFeedback';
import { musicSequencer } from '../../audio/MusicSequencer';
import { narratorEngine } from '../../audio/NarratorEngine';
import { soundEngine } from '../../audio/SoundEngine';
import { useGameStore } from '../../store/useGameStore';
import { isTouchUi } from '../inputMode';
import { useShotReplayStore } from '../../store/useShotReplayStore';
import { useOnlineStore } from '../../store/useOnlineStore';
import { MatchIntroOverlay } from '../MatchIntroOverlay';
import { StoryCinematicOverlay } from '../story/StoryCinematicOverlay';
import { buildStoryCinematic, hasPendingStoryScene, storyCinematic } from '../story/storyCinematic';
import '../story/storyCinematic.css';
import { isPhonePortrait } from '../orientation';
import { useTutorialStore } from '../../store/useTutorialStore';
import { createTutorialDirector, TutorialDirector } from '../tutorialDirector';
import { attachMatchInputHandlers, gamepadInputPatch, matchInputPatch } from './matchInputHandlers';
import { reportOfflineMatchTelemetry } from './offlineTelemetry';
import { attachOnlineMatchHandlers, HiddenTerrainBacklog } from './onlineMatchSync';
import { PauseModal, TutorialOverlay, preloadMatchPanels } from './lazyMatchPanels';
import { MatchHudLayer } from './MatchHudLayer';

export function MatchView() {
  const gpuCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const fpsRef = useRef<HTMLSpanElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const gpuRendererRef = useRef<MatchGpuRenderer | null>(null);
  const victoryTimeoutRef = useRef<number | null>(null);
  const pingsRef = useRef<MapPingPayload[]>([]);
  const [pauseReplay, setPauseReplay] = useState<ShotReplayRecord | null>(null);
  const [loopError, setLoopError] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const inputRef = useRef<{
    apply: (patch: Partial<InputState>) => void;
    reset: (cancel: boolean) => void;
  } | null>(null);
  const introVisible = useRef(false);
  const closeIntro = useCallback(() => {
    introVisible.current = false;
    setShowIntro(false);
  }, []);
  const [introTimeOfDay, setIntroTimeOfDay] = useState<TimeOfDay>('day');
  const skipStoryScene = useCallback(() => storyCinematic.skip(engineRef.current?.camera ?? null), []);

  const activeMatchConfig = useGameStore((s) => s.activeMatchConfig);
  const matchRunId = useGameStore((s) => s.matchRunId);
  const pauseOpen = useGameStore((s) => s.pauseOpen);
  const typeChartOpen = useGameStore((s) => s.typeChartOpen);
  const screenShake = useGameStore((s) => s.screenShake);
  const cinematicCamera = useGameStore((s) => s.cinematicCamera);
  const quickTurnFlow = useGameStore((s) => s.quickTurnFlow);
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
  const cosmetics = useMemo(() => getEffectiveCosmetics(trainerProfile), [trainerProfile]);
  const masteryLooks = useMemo(() => computeMasteryLooks(trainerProfile), [trainerProfile]);

  useEffect(() => {
    rendererRef.current?.setMutedPlayerIds(mutedPlayerIds);
  }, [mutedPlayerIds, matchRunId]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.camera.shakeScale = screenShake;
      engineRef.current.camera.autoZoomEnabled = cinematicCamera;
      // Offline only: online matches are simulated by the server at a fixed pace
      engineRef.current.quickTurnFlow = quickTurnFlow && !inOnlineMatch;
    }
    if (rendererRef.current) {
      rendererRef.current.colorblindMode = colorblindMode;
      rendererRef.current.overheadMode = overheadMode;
      rendererRef.current.tombstoneStyle = cosmetics.tombstoneStyle;
      rendererRef.current.shotTrailStyle = cosmetics.shotTrailStyle;
      rendererRef.current.shinySkins = masteryLooks.shiny;
      rendererRef.current.masteryStarSkins = masteryLooks.stars;
      rendererRef.current.speechBubbleScale =
        textScale === 'xlarge' ? 1.32 : textScale === 'large' ? 1.16 : 1.0;
      rendererRef.current.cleanFrame = photoMode;
      rendererRef.current.photoFilter = photoMode ? photoFilter : 'none';
    }
  }, [
    screenShake,
    cinematicCamera,
    quickTurnFlow,
    inOnlineMatch,
    colorblindMode,
    overheadMode,
    cosmetics.tombstoneStyle,
    cosmetics.shotTrailStyle,
    masteryLooks,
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
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    const gpuCanvas = gpuCanvasRef.current;
    let gpu: MatchGpuRenderer | null = null;
    let gpuInitPending = false;
    let gpuFailed = false;
    let gpuGen = 0;

    const releaseGpu = () => {
      gpuGen++;
      gpuInitPending = false;
      if (gpu) {
        gpu.dispose();
        gpu = null;
        gpuRendererRef.current = null;
      }
      if (gpuCanvas) {
        gpuCanvas.style.opacity = '0';
        // Drop the hidden backing store too (~20 MB at 2K): resize() sizes it again on the next Ultra
        gpuCanvas.width = 0;
        gpuCanvas.height = 0;
      }
    };

    const ensureGpuForQuality = (qual: typeof initStore.particleQuality, eng: GameEngine) => {
      if (!usesGpuCompositor(qual) || !browserHasWebGpu() || !gpuCanvas || gpuFailed || eng.config.demoMode) {
        releaseGpu();
        return;
      }
      if (gpu || gpuInitPending) return;
      const token = ++gpuGen;
      gpuInitPending = true;
      void import('../../renderer/gpu/MatchGpuRenderer')
        .then(async ({ MatchGpuRenderer }) => {
          if (token !== gpuGen) return;
          const created = await MatchGpuRenderer.create(gpuCanvas);
          if (token !== gpuGen) {
            created?.dispose();
            return;
          }
          gpuInitPending = false;
          if (!created) {
            gpuFailed = true;
            return;
          }
          gpu = created;
          gpuRendererRef.current = created;
          gpu.resize(logicalW, logicalH, dpr, useGameStore.getState().particleQuality);
          gpu.syncTerrain(eng, useGameStore.getState().particleQuality);
          gpuCanvas.style.opacity = '1';
          schedulePausedRepaint();
        })
        .catch(() => {
          if (token === gpuGen) {
            gpuInitPending = false;
            gpuFailed = true;
          }
        });
    };

    const renderFrameVisuals = (dtSec: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const curQual = useGameStore.getState().particleQuality;
      if (gpu && usesGpuCompositor(curQual)) {
        try {
          gpu.render(
            engine,
            dtSec,
            logicalW,
            logicalH,
            curQual,
            renderer.lightFlashes,
            renderer.getBiomeProps(),
            renderer.shinySkins,
            renderer.shotTrailStyle,
            renderer.photoFilter,
            renderer.sceneArt(engine, logicalW, logicalH, dpr),
          );
          renderer.renderOverlay(ctx, engine, dtSec, logicalW, logicalH);
          return;
        } catch (gpuErr) {
          console.warn('GPU compositor fallback to Canvas 2D:', gpuErr);
          gpuFailed = true;
          releaseGpu();
        }
      }
      renderer.render(ctx, engine, dtSec, logicalW, logicalH);
    };

    let victoryScheduled = false;
    let lastSavedTurn = -1;
    const isTutorial = Boolean(activeMatchConfig.tutorial);
    let tutorialDirector: TutorialDirector | null = null;
    narratorEngine.setSuppressed(isTutorial);
    // The engine already emits (turn_start, story lines) from its own constructor. Gloomworm may
    // answer one of those, so nothing here can touch `engine` before it has been assigned.
    let liveEngine: GameEngine | null = null;
    narratorEngine.setTurnSource(() => liveEngine?.turnMachine.turnCount ?? 1);
    const renderer = new CanvasRenderer();
    // Music tension, haptics, Gloomworm's blunder lines and the Nemesis mark (presentation only)
    let feedback: MatchFeedback | null = null;
    const onlineState = useOnlineStore.getState();
    const isOnline = onlineState.inOnlineMatch;
    const localPlayerId = isOnline ? onlineState.playerId : null;
    const localMatch = usesLocalSave(activeMatchConfig, isOnline);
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
          localMatch &&
          snapshot.phase === 'PLAYER_CONTROL' &&
          snapshot.turnCount !== lastSavedTurn
        ) {
          lastSavedTurn = snapshot.turnCount;
          // Serialising the terrain and writing storage takes a few ms: wait for idle
          // time between frames instead of stealing the first frame of the turn.
          const save = () => {
            if (engineRef.current === engine) {
              const savedOk = saveLocalMatch(engine.exportLocalSaveState());
              if (!savedOk) {
                reportClientError('saveLocalMatch', 'No se pudo guardar la partida local (cuota/almacenamiento)', false);
              }
            }
          };
          if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(save, { timeout: 300 });
          else window.setTimeout(save, 0);
        }
        if (
          snapshot.phase === 'MATCH_OVER' &&
          snapshot.matchSummary &&
          !victoryScheduled &&
          !isTutorial
        ) {
          victoryScheduled = true;
          const summary = snapshot.matchSummary;
          // Best-shot replay for the victory screen (offline matches capture it, see below)
          useShotReplayStore.getState().setLastShotReplay(summary.bestShot ? engine.bestShotReplay : null);
          // Online balance telemetry is recorded authoritatively ONCE on the server. Offline matches
          // (vs CPU, most of the play time) are reported by the client — only with a registered account.
          if (localMatch) reportOfflineMatchTelemetry(summary, activeMatchConfig);
          victoryTimeoutRef.current = window.setTimeout(() => {
            victoryTimeoutRef.current = null;
            // Story levels fold the result into the chapter run and go back to the map
            if (summary.story) useGameStore.getState().finishStoryLevel(summary);
            else finishMatch(summary, localPlayerId);
          }, summary.story ? 2600 : 2000);
        }
      },
      onEvent: (ev) => {
        renderer.handleEngineEvent(ev);
        gpu?.handleEngineEvent(ev, engine);
        soundEngine.handleEngineEvent(ev);
        feedback?.onEvent(ev);
        tutorialDirector?.onEvent(ev);
        if (ev.type === 'story_line' && ev.text) narratorEngine.showLine(ev.text);
        if (activeMatchConfig.practice && ev.type === 'damage' && (ev.value ?? 0) > 0) {
          const target = engine.worms.find(w => w.id === ev.wormId);
          if (target && target.teamId !== engine.getTutorialHumanTeamId()) {
            useTutorialStore.getState().hitTarget(target.type, ev.effectiveness === 'super');
          }
        }
        if (ev.type === 'weather_change') {
          soundEngine.setBiomeAmbient(activeMatchConfig.biome, engine.weather, engine.timeOfDay);
        }
        // Live mid-match achievement toasts (offline / human matches)
        if (localMatch) {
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
          if (hiddenTerrain.dirtyRects.length < 160) {
            hiddenTerrain.dirtyRects.push({ rect, scorch: Boolean(applyScorch) });
          } else {
            hiddenTerrain.needsFullRebuild = true;
          }
        } else {
          renderer.handleTerrainRegionDirty(engine.terrain, rect, Boolean(applyScorch));
          gpu?.handleTerrainRegionDirty(engine.terrain, rect, Boolean(applyScorch));
        }
      },
      onTerrainSlabsCut: (slabs) => {
        renderer.handleTerrainSlabsCut(slabs);
      },
      onTerrainChunkDetached: (chunk) => {
        renderer.handleTerrainChunkDetached(chunk);
      },
      onTerrainChunkLanded: (chunk, rewelded) => {
        renderer.handleTerrainChunkLanded(chunk, rewelded);
      },
    });

    liveEngine = engine;
    engine.camera.shakeScale = initStore.screenShake;
    engine.camera.autoZoomEnabled = initStore.cinematicCamera;
    engine.quickTurnFlow = initStore.quickTurnFlow && !isOnline;
    engine.camera.ultraCinematics = initStore.particleQuality === 'ultra';
    const initCos = getEffectiveCosmetics(initStore.trainerProfile);
    const initLooks = computeMasteryLooks(initStore.trainerProfile);
    renderer.shinySkins = initLooks.shiny;
    renderer.masteryStarSkins = initLooks.stars;
    renderer.overheadMode = initStore.overheadMode;
    renderer.tombstoneStyle = initCos.tombstoneStyle;
    renderer.shotTrailStyle = initCos.shotTrailStyle;
    engineRef.current = engine;
    feedback = createMatchFeedback(engine, { localPlayerId });
    renderer.nemesisWormIds = feedback.nemesisWormIds;
    preloadMatchPanels();
    const isFreshLocalMatch = localMatch && !initStore.pendingResumeSave;
    const manual = import.meta.env.DEV && !isOnline && new URLSearchParams(location.search).has('step');
    // Story chapter openers and guardians get their own in-engine scene instead of the VS card
    // (story matches are never saved, so every story match is a fresh one)
    let storyScenePending = !isOnline && !manual && hasPendingStoryScene(activeMatchConfig.story?.levelId);
    introVisible.current = isFreshLocalMatch && !manual && !storyScenePending;
    setShowIntro(introVisible.current);
    setIntroTimeOfDay(engine.timeOfDay);
    soundEngine.setBiomeAmbient(activeMatchConfig.biome, engine.weather, engine.timeOfDay);
    // Rejoining an online match already under way (reload, reconnect): no start fanfare and no
    // "welcome to my game" from Gloomworm in the middle of the fight.
    const rejoiningOnline = isOnline && (onlineState.matchInit?.snapshot.elapsedTime ?? 0) > 6;
    if (!activeMatchConfig.demoMode && !initStore.pendingResumeSave && !rejoiningOnline) {
      soundEngine.playMatchStart();
    }
    if (initStore.pendingResumeSave && localMatch) {
      engine.restoreLocalSaveState(initStore.pendingResumeSave);
      initStore.clearPendingResumeSave();
    }
    // Offline matches remember the state before each shot so the best one can be replayed
    useShotReplayStore.getState().setLastShotReplay(null);
    engine.shotReplayCapture = localMatch;
    if (activeMatchConfig.practice) {
      useTutorialStore.getState().resetTargets();
      // Free practice: the whole arsenal, infinite
      engine.setTutorialLoadout(WEAPONS.map((w) => w.id), 'flamethrower');
    } else if (isTutorial) {
      tutorialDirector = createTutorialDirector(engine);
    }
    const onlineClient = isOnline ? getLoadedOnlineClient() : null;

    // Terrain changes received while the tab is hidden are replayed (or fully rebuilt) on return.
    const hiddenTerrain: HiddenTerrainBacklog = { dirtyRects: [], needsFullRebuild: false };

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

      attachOnlineMatchHandlers({
        engine,
        renderer,
        onlineClient,
        pingsRef,
        onEvent: (ev) => feedback?.onEvent(ev),
        onTerrainResync: () => gpu?.syncTerrain(engine, useGameStore.getState().particleQuality),
      });
    } else {
      renderer.syncTerrain(engine, isFreshLocalMatch);
      setHud(engine.getHudSnapshot());
    }
    // Compile the terrain-breaking code on a copy of this map while the match is still loading,
    // so the first explosion doesn't stall (~10 ms here instead of a hitch mid-shot).
    warmUpTerrainCode(engine.terrain);

    const canControlNow = () => (!isOnline || Boolean(localPlayerId)) && engine.canPlayerControl(localPlayerId);
    const sendOrSetInput = (patch: Partial<InputState>) => {
      if (isOnline && (!onlineClient || !canControlNow())) return;
      const input = matchInputPatch(engine, patch, useGameStore.getState().chargeMode === 'toggle', isOnline);
      if (!input) return;
      engine.setInput(input);
      onlineClient?.sendInput(input);
    };
    const sendOrResetInputs = (cancelCharge: boolean) => {
      engine.resetInputs(cancelCharge);
      if (canControlNow()) {
        onlineClient?.sendInput(cancelCharge ? { cancelCharge: true } :
          { left: false, right: false, up: false, down: false, fireHeld: false });
      }
    };
    inputRef.current = { apply: sendOrSetInput, reset: sendOrResetInputs };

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
    // FPS back-off as a backing-store pixel budget; a lower resolution is only kept if it buys frames.
    const adaptive = new AdaptiveResolution();
    // Loading textures, the VS intro and resizes cost a few uneven frames. They say
    // nothing about the device, so resolution only adapts once play has settled.
    adaptive.settle(performance.now(), 2500);
    let dpr = targetHighDpr;
    let canvasRect = initial.rect;
    const computeMinimapVisible = (w: number, h: number) => w >= 640 && h > 520;
    let minimapVisible = computeMinimapVisible(logicalW, logicalH);
    let cachedMinimapCtx: CanvasRenderingContext2D | null = null;
    let minimapAccum = 0;

    // Decode terrain during the opaque VS intro, with a fallback if skipped.
    let warmingUp = isFreshLocalMatch && !manual;
    const warmupDeadline = performance.now() + 250;
    let pendingDprChange = false;
    const resize = (renderNow: boolean = true) => {
      pendingDprChange = false;
      const m = measureCanvas();
      logicalW = m.w;
      logicalH = m.h;
      const qual = useGameStore.getState().particleQuality;
      targetHighDpr = qualityTargetDpr();
      if (qual !== appliedQuality) {
        // Preset changed in Settings: start again from the new preset's resolution
        appliedQuality = qual;
        adaptive.reset(performance.now());
      }
      const area = logicalW * logicalH;
      // Hard cap on backing-store pixels (4K max; iOS Safari kills canvases above ~16.7M px)
      const pixelBudgetDpr = Math.sqrt(qualityProfile(qual).maxPixels / area);
      // FPS back-off, never below the Low floor
      const adaptiveDpr = Math.max(
        adaptiveDprFloor(qual, targetHighDpr, window.devicePixelRatio || 1),
        Math.sqrt(adaptive.budget / area),
      );
      dpr = Math.max(0.5, Math.min(targetHighDpr, pixelBudgetDpr, adaptiveDpr));
      const nextW = Math.round(logicalW * dpr);
      const nextH = Math.round(logicalH * dpr);
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;
      canvasRect = m.rect;
      minimapVisible = computeMinimapVisible(logicalW, logicalH);
      engine.camera.setViewport(logicalW, logicalH);
      // Touch controls cover the bottom ~30 % of the screen: keep the followed worm a bit higher
      engine.camera.followBiasY = isTouchUi() ? 0.09 : 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      gpu?.resize(logicalW, logicalH, dpr, qual);
      if (renderNow && !warmingUp) {
        renderFrameVisuals(0);
      }
    };
    resize(true);
    ensureGpuForQuality(initStore.particleQuality, engine);

    let resizeRaf = 0;
    let pausedRepaintRaf = 0;
    const schedulePausedRepaint = () => {
      if (pausedRepaintRaf || document.hidden || warmingUp) return;
      pausedRepaintRaf = requestAnimationFrame(() => {
        pausedRepaintRaf = 0;
        if (document.hidden || warmingUp) return;
        const st = useGameStore.getState();
        const isPaused = isOnline
          ? document.hidden
          : st.pauseOpen || st.typeChartOpen || st.photoMode || document.hidden || isPhonePortrait();
        if (!isPaused) return;
        renderFrameVisuals(0);
      });
    };
    renderer.onAsyncVisualReady = schedulePausedRepaint;
    const scheduleResize = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        resize();
        // Entering/leaving fullscreen or dragging the window costs a few uneven frames:
        // they must not be read as a slow GPU (that used to blur the game after fullscreen).
        fpsFrames = fpsRawAccum = 0;
        if (adaptive.settle(performance.now(), 1500)) resize();
      });
    };
    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', scheduleResize);
    window.visualViewport?.addEventListener('resize', scheduleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleResize) : null;
    resizeObserver?.observe(canvas);
    const unsubSettings = useGameStore.subscribe((st, prev) => {
      if (st.pauseOpen !== prev.pauseOpen) {
        setPauseReplay(st.pauseOpen && localMatch ? engine.pendingShotReplay : null);
      }
      const resumedFromOverlay =
        (prev.pauseOpen && !st.pauseOpen) ||
        (prev.typeChartOpen && !st.typeChartOpen) ||
        (prev.photoMode && !st.photoMode);
      if (resumedFromOverlay) {
        // Don't let time spent in the pause menu expire the DPR settle window or count
        // the first post-resume shader/HD warmup frames as a slow GPU.
        fpsFrames = fpsRawAccum = 0;
        if (adaptive.settle(performance.now(), 2500)) scheduleResize();
      }
      if (st.particleQuality === prev.particleQuality) return;
      renderer.particles.setQuality(st.particleQuality);
      engine.camera.ultraCinematics = st.particleQuality === 'ultra';
      ensureGpuForQuality(st.particleQuality, engine);
      fpsFrames = fpsRawAccum = 0;
      adaptive.reset(performance.now());
      scheduleResize();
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
        if (hiddenTerrain.needsFullRebuild) {
          hiddenTerrain.needsFullRebuild = false;
          hiddenTerrain.dirtyRects = [];
          renderer.syncTerrain(engine);
          gpu?.syncTerrain(engine, useGameStore.getState().particleQuality);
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

    const detachInputHandlers = attachMatchInputHandlers({
      engine,
      renderer,
      canvas,
      isOnline,
      onlineClient,
      canControlNow,
      sendOrSetInput,
      presenting: () => introVisible.current || storyScenePending || storyCinematic.active,
      getCanvasRect: () => canvasRect,
    });

    const detachAllListeners = () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (pausedRepaintRaf) cancelAnimationFrame(pausedRepaintRaf);
      renderer.onAsyncVisualReady = undefined;
      resizeObserver?.disconnect();
      unsubSettings();
      window.removeEventListener('resize', scheduleResize);
      window.removeEventListener('orientationchange', scheduleResize);
      window.visualViewport?.removeEventListener('resize', scheduleResize);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      detachInputHandlers();
    };

    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsRawAccum = 0;
    const gamepadPoller = new GamepadPoller();
    let gamepadWasInModal = false;
    let lastPadInput: GamepadInputFrame | null = null;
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
        if (warmingUp) {
          warmingUp = introVisible.current && !pausedNow && now < warmupDeadline
            && renderer.warmUp(logicalW, logicalH, dpr);
          if (pausedNow && !store.photoMode) renderFrameVisuals(0);
        }

        // Photo mode: keep camera pan/zoom & filter rendering alive while physics stays frozen
        if (store.photoMode && !document.hidden) {
          const gpPhoto = gamepadPoller.poll();
          if (gpPhoto?.pausePressed || gpPhoto?.cancelPressed) {
            store.setPhotoMode(false);
          }
          engine.camera.update(dt);
          renderFrameVisuals(0);
          rafId = requestAnimationFrame(frame);
          return;
        }

        // Story scene: the camera follows its script over the live map while the match waits
        if (storyScenePending) {
          storyScenePending = false;
          const plan = buildStoryCinematic(engine);
          if (plan) storyCinematic.start(plan, engine.camera);
        }
        // Let TURN_INTRO settle the camera under the VS card. Never spend the
        // player's clock, charge a shot or advance the AI behind a presentation.
        if (introVisible.current || storyCinematic.active) {
          const pad = gamepadPoller.poll();
          if (!gamepadWasInModal) gamepadWasInModal = true;
          else if (!pausedNow && (pad?.confirmPressed || pad?.pausePressed || pad?.cancelPressed)) {
            if (introVisible.current) closeIntro();
            else storyCinematic.skip(engine.camera);
          }
          if (introVisible.current && engine.turnMachine.phase !== 'TURN_INTRO') {
            engine.paused = true;
            rafId = requestAnimationFrame(frame);
            return;
          }
        }
        if (storyCinematic.active) {
          engine.paused = true;
          if (!document.hidden) {
            if (!pausedNow) storyCinematic.step(dt, engine.camera);
            renderFrameVisuals(0);
          }
          rafId = requestAnimationFrame(frame);
          return;
        }

        // Poll Gamepad controller (preserves toggle-button edge state so Start/Y never flicker!)
        if (introVisible.current) {
          // Input was consumed by the presentation above.
        } else if (pausedNow || store.arsenalOpen || store.typeChartOpen || store.pauseOpen || rotateBlocked || (isOnline && isEditableEventTarget(document.activeElement))) {
          gamepadWasInModal = true;
          // Preserve button edges so holding A/B cannot confirm or dismiss a newly opened menu.
          lastPadInput = null;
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
            } else if (store.pauseOpen && document.querySelectorAll('dialog[open]').length < 2) {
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
            lastPadInput = null;
          } else if (gp) {
            if (gp.pausePressed) {
              store.setPauseOpen(true);
            } else {
              const patch = gamepadInputPatch(gp, lastPadInput, engine.input);
              lastPadInput = gp;
              if (patch) sendOrSetInput(patch);
              if (gp.toggleArsenal && canControlNow() && (canSwitchWeapon(engine.turnMachine.phase) || engine.turnMachine.phase === 'CHARGING')) {
                store.setArsenalOpen(true);
              }
              if (gp.centerCamera) engine.centerCameraOnActiveWorm();
              if (gp.repeatShot && !isOnline) engine.repeatLastShot();
              if (gp.signature) window.dispatchEvent(new CustomEvent('pokeworms:use-signature'));
              if (gp.tacticalView) window.dispatchEvent(new CustomEvent('pokeworms:toggle-tactical'));
            }
          }
        }

        if (!pausedNow) {
          // Drain queued hidden-tab dirty rects smoothly (max 16/frame instead of 120 in one spike!)
          if (hiddenTerrain.dirtyRects.length > 0) {
            const batch = Math.min(16, hiddenTerrain.dirtyRects.length);
            for (let i = 0; i < batch; i++) {
              const item = hiddenTerrain.dirtyRects.shift()!;
              renderer.handleTerrainRegionDirty(engine.terrain, item.rect, item.scorch);
              gpu?.handleTerrainRegionDirty(engine.terrain, item.rect, item.scorch);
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
          feedback?.onFrame(now);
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
          // Changing the backing size clears every pixel. Commit it right before
          // drawing, never at the end of the frame or while paused.
          if (pendingDprChange && !warmingUp) resize(false);
          if (!warmingUp) renderFrameVisuals(dt);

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
          if (!warmingUp && minimapVisible && minimapAccum >= 0.08) {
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
            if (introVisible.current) adaptive.settle(now, 2000);
            // Never below the preset's floor; a lower resolution stays only if it buys frames
            // (a 30 Hz battery cap or a busy CPU get their sharp picture back after a short trial).
            const dprFloor = adaptiveDprFloor(appliedQuality, targetHighDpr, window.devicePixelRatio || 1);
            if (adaptive.update({ fps, pixels: canvas.width * canvas.height, atFloor: dpr <= dprFloor + 0.01, now })) {
              pendingDprChange = true;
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

    // Local development only. Opt in to manual stepping with ?step for repeatable input tests.
    const debugWindow = window as Window & {
      render_game_to_text?: () => string;
      advanceTime?: (ms: number) => void;
      __POKEWORMS_DEBUG__?: unknown;
    };
    if (import.meta.env.DEV) {
      debugWindow.__POKEWORMS_DEBUG__ = {
        renderer,
        engine,
        getGpuDiagnostics: () => gpu?.getDiagnostics() ?? { backend: 'canvas2d' },
        getGpuRenderer: () => gpu,
      };
    }
    if (import.meta.env.DEV && !isOnline) {
      debugWindow.render_game_to_text = () => JSON.stringify({
        phase: engine.turnMachine.phase, paused: engine.paused, timer: engine.turnMachine.turnTimer,
        map: engine.config.topography, biome: engine.config.biome, active: engine.getActiveWorm()?.id,
        ai: engine.isActiveWormAI() ? engine.ai.plan : null,
        charge: engine.getActiveWorm()?.chargeRatio,
        weapon: engine.getActiveTeam()?.selectedWeapon,
        practiceStars: engine.config.practice ? useTutorialStore.getState().practiceStars : undefined,
        practiceHits: engine.config.practice ? useTutorialStore.getState().practiceHits : undefined,
        coordinates: 'world px, top left origin, right +x, down +y',
        wind: engine.wind, water: engine.waterLevel,
        worms: engine.worms.map(({ id, x, y, hp, teamId, alive, grounded, vx, vy, stamina }) => ({
          id, x, y, hp, teamId, alive, grounded, vx, vy, stamina,
        })),
        projectiles: engine.projectiles.map(({ x, y }) => ({ x, y })),
      });
      if (manual) {
        debugWindow.advanceTime = (ms) => {
          const steps = Math.max(1, Math.round(ms * 0.06));
          for (let i = 0; i < steps; i++) {
            frame(lastTime + 1000 / 60);
            cancelAnimationFrame(rafId);
          }
        };
      }
    }
    if (!manual) rafId = requestAnimationFrame(frame);

    return () => {
      inputRef.current = null;
      if (import.meta.env.DEV) delete debugWindow.__POKEWORMS_DEBUG__;
      if (import.meta.env.DEV && !isOnline) delete debugWindow.render_game_to_text;
      if (manual) delete debugWindow.advanceTime;
      cancelAnimationFrame(rafId);
      storyCinematic.skip(null);
      soundEngine.stopBiomeAmbient();
      musicSequencer.setUrgency(false);
      feedback?.dispose();
      releaseGpu();
      renderer.dispose();
      if (isOnline && onlineClient) {
        onlineClient.setPlayoutModeProvider(null);
        onlineClient.setMatchHandlers({});
      }
      if (victoryTimeoutRef.current !== null) {
        window.clearTimeout(victoryTimeoutRef.current);
        victoryTimeoutRef.current = null;
      }
      detachAllListeners();
      tutorialDirector?.dispose();
      if (isTutorial) narratorEngine.setSuppressed(false);
      narratorEngine.setTurnSource(null);
    };
  }, [activeMatchConfig, matchRunId, setHud, finishMatch, closeIntro]);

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
    const gpuCanvas = gpuCanvasRef.current;
    if (gpuRendererRef.current && gpuCanvas && gpuCanvas.width > 0 && gpuCanvas.height > 0) {
      const merged = document.createElement('canvas');
      merged.width = canvas.width;
      merged.height = canvas.height;
      const mctx = merged.getContext('2d');
      if (mctx) {
        mctx.drawImage(gpuCanvas, 0, 0, merged.width, merged.height);
        mctx.drawImage(canvas, 0, 0, merged.width, merged.height);
        link.href = merged.toDataURL('image/png');
      } else {
        link.href = canvas.toDataURL('image/png');
      }
    } else {
      link.href = canvas.toDataURL('image/png');
    }
    link.download = `pokeworms-foto-${Date.now()}.png`;
    link.click();
  }, []);

  const handleTouchInput = useCallback((patch: Partial<InputState>) => {
    const store = useGameStore.getState();
    if (introVisible.current || storyCinematic.active || store.pauseOpen || store.photoMode ||
        store.typeChartOpen || store.arsenalOpen) return;
    inputRef.current?.apply(patch);
  }, []);

  const handleResetInputs = useCallback(() => inputRef.current?.reset(false), []);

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
      <canvas
        ref={gpuCanvasRef}
        data-gpu-canvas=""
        className="absolute inset-0 w-full h-full block pointer-events-none"
        style={{ opacity: 0 }}
      />
      <canvas ref={canvasRef} data-game-canvas="" className="relative z-1 w-full h-full block touch-none" />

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

      {activeMatchConfig?.story && <StoryCinematicOverlay onSkip={skipStoryScene} />}

      {showIntro && activeMatchConfig && (
        <MatchIntroOverlay
          config={activeMatchConfig}
          timeOfDay={introTimeOfDay}
          onComplete={closeIntro}
        />
      )}

      <Suspense fallback={null}>
        {activeMatchConfig?.tutorial && <TutorialOverlay onSelectWeapon={handleSelectWeapon} />}

        {pauseOpen && (
          <PauseModal
            open={pauseOpen}
            replay={pauseReplay}
            onClose={handleClosePause}
            inMatch={true}
          />
        )}
      </Suspense>
    </div>
  );
}

/** Which of the player's Poké-Worms show their shiny palette / mastery ★ in battle (cosmetic only). */
function computeMasteryLooks(profile: TrainerProfile): { shiny: Set<string>; stars: Set<string> } {
  const shiny = new Set<string>();
  const stars = new Set<string>();
  for (const skin of POKEMON_SKINS) {
    if (isShinyActive(profile, skin.id)) shiny.add(skin.id);
    if (hasMasteryStar(profile, skin.id)) stars.add(skin.id);
  }
  return { shiny, stars };
}
