import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Gift,
  Globe,
  GraduationCap,
  Play,
  RotateCw,
  Settings,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  buildDailyMissions,
  getTodayDailyRecord,
  getTodayDateKey,
  loadMissionProgress,
} from '../data/missions';
import { POKEMON_SKINS } from '../data/pokemonSkins';
import { ACHIEVEMENTS, computeLevelFromXp, getUnlockedOfflineSkins } from '../data/progression';
import { hasCompletedTutorial } from '../data/tutorial';
import { WEAPONS } from '../data/weapons';
import { GameEngine } from '../engine/GameEngine';
import { loadLocalMatch } from '../engine/MatchPersistence';
import { soundEngine } from '../audio/SoundEngine';
import { tr } from '../i18n';
import { CanvasRenderer } from '../renderer/CanvasRenderer';
import { spriteLoader } from '../renderer/SpriteLoader';
import { TEAM_PALETTE, useGameStore } from '../store/useGameStore';
import { PokeWormsLogo } from './AssetIcons';
import { LoadingProgressBar } from './LoadingProgressBar';
import { useMenuGamepadNav } from './useMenuGamepadNav';

// Cache the scenic demo engine & renderer across menu visits so returning from a match
// never stalls the main thread regenerating & rebuilding a 2400x1100 terrain!
let cachedMenuDemo: { engine: GameEngine; renderer: CanvasRenderer } | null = null;

function getOrCreateDemoEngine(): { engine: GameEngine; renderer: CanvasRenderer } {
  if (cachedMenuDemo) return cachedMenuDemo;
  const renderer = new CanvasRenderer();
  const engine = createDemoEngine(renderer);
  cachedMenuDemo = { engine, renderer };
  return cachedMenuDemo;
}

export function MainMenu() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startQuickMatch = useGameStore((s) => s.startQuickMatch);
  const resumeSavedLocalMatch = useGameStore((s) => s.resumeSavedLocalMatch);
  const startDailyChallenge = useGameStore((s) => s.startDailyChallenge);
  const startTutorial = useGameStore((s) => s.startTutorial);
  const tutorialDone = useMemo(() => hasCompletedTutorial(), []);
  const setScreen = useGameStore((s) => s.setScreen);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setAchievementsOpen = useGameStore((s) => s.setAchievementsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const anyModalOpen = useGameStore((s) => s.typeChartOpen || s.achievementsOpen || s.settingsOpen);
  const trainerProfile = useGameStore((s) => s.trainerProfile);
  const claimMission = useGameStore((s) => s.claimMission);
  const language = useGameStore((s) => s.language);

  useMenuGamepadNav(!anyModalOpen);

  const [missionRefresh, setMissionRefresh] = useState(0);
  const savedMatch = useMemo(() => loadLocalMatch(), []);
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const dailyRecord = useMemo(() => getTodayDailyRecord(), []);
  const missions = useMemo(() => buildDailyMissions(), []);
  const missionProgress = useMemo(() => {
    void missionRefresh;
    return loadMissionProgress();
  }, [missionRefresh]);

  const lvInfo = computeLevelFromXp(trainerProfile.xp);
  const unlockedOfflineCount = getUnlockedOfflineSkins(trainerProfile).size;

  useEffect(() => {
    spriteLoader.preloadAll();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const { engine, renderer } = getOrCreateDemoEngine();
    let logicalW = window.innerWidth;
    let logicalH = window.innerHeight;
    // Crisp scenic menu background (1.25 DPR max at 30 FPS — sharp without wasting GPU)
    let dpr = Math.min(1.25, window.devicePixelRatio || 1);

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(r.width || window.innerWidth));
      const nextH = Math.max(1, Math.round(r.height || window.innerHeight));
      const nextDpr = Math.min(1.25, window.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(nextW * nextDpr));
      const ph = Math.max(1, Math.round(nextH * nextDpr));
      if (canvas.width === pw && canvas.height === ph && logicalW === nextW && logicalH === nextH) {
        return;
      }
      logicalW = nextW;
      logicalH = nextH;
      dpr = nextDpr;
      canvas.width = pw;
      canvas.height = ph;
      engine.camera.setViewport(logicalW, logicalH);
    };
    resize();
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    if (resizeObserver) {
      resizeObserver.observe(canvas);
    } else {
      window.addEventListener('resize', resize);
    }

    let rafId = 0;
    let lastTime = performance.now();
    let frameAccum = 0;
    let consecutiveErrors = 0;

    // Lightweight scenic menu background: gentle camera pan at ~30 FPS without burning CPU/battery on full AI combat!
    const loop = (now: number) => {
      try {
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;

        const store = useGameStore.getState();
        if (!document.hidden && !store.typeChartOpen && !store.settingsOpen) {
          frameAccum += dt;
          if (frameAccum >= 1 / 30) {
            const stepDt = frameAccum;
            frameAccum = 0;
            engine.elapsedTime += stepDt;
            const panX = 1200 + Math.sin(engine.elapsedTime * 0.14) * 420;
            const panY = 520 + Math.cos(engine.elapsedTime * 0.11) * 45;
            engine.camera.follow(panX, panY, false);
            engine.camera.update(stepDt);

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderer.render(ctx, engine, stepDt, logicalW, logicalH);
          }
        }
        consecutiveErrors = 0;
        rafId = requestAnimationFrame(loop);
      } catch (err) {
        consecutiveErrors++;
        console.error('MainMenu background error:', err);
        if (consecutiveErrors < 5) {
          rafId = requestAnimationFrame(loop);
        }
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden flex items-center justify-center">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full block"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-slate-950/40 to-slate-950/80" />

      {/* Scrollable layer: menu never gets clipped on short/narrow screens (phones, landscape, split-screen) */}
      <div className="absolute inset-0 z-10 overflow-y-auto overscroll-contain custom-scroll safe-screen flex">
      <div className="animate-fade-in-up relative w-full max-w-lg short:max-w-3xl m-auto flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider comic-border-sm mb-2">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> {tr('menu.badge', language)}
        </div>

        <h1 className="sr-only">PokéWorms</h1>
        <PokeWormsLogo className="h-20 sm:h-28 short:h-16 w-auto" />
        <LoadingProgressBar />

        {/* Visible Trainer Level & XP Bar */}
        <button
          type="button"
          onClick={() => setAchievementsOpen(true)}
          className="mt-2 inline-flex items-center gap-3 px-3.5 py-1.5 rounded-2xl bg-slate-950/88 hover:bg-slate-900 border border-slate-700/90 cursor-pointer transition-colors"
          title="Ver logros y desbloqueos"
        >
          <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-black text-xs">
            NV {lvInfo.level}
          </span>
          <div className="w-28 sm:w-36 h-2.5 rounded-full bg-slate-800 border border-slate-700 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-emerald-400"
              style={{ width: `${Math.round(lvInfo.progressRatio * 100)}%` }}
            />
          </div>
          <span className="text-[0.6875rem] font-black text-slate-200 tabular-nums">
            {lvInfo.currentLevelXp}/{lvInfo.nextLevelXp} XP
          </span>
          <span className="hidden sm:inline text-[0.65rem] font-bold text-emerald-300">
            · {unlockedOfflineCount}/{POKEMON_SKINS.length} Worms · {WEAPONS.length} Armas
          </span>
        </button>

        <div className="mt-4 short:mt-2.5 w-full space-y-2.5 short:space-y-0 short:grid short:grid-cols-2 short:gap-3 short:items-start">
          <div className="space-y-2.5">
          {savedMatch && (
            <button
              type="button"
              onClick={() => resumeSavedLocalMatch()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-gradient-to-b from-cyan-400 to-sky-600 hover:from-cyan-300 hover:to-sky-500 text-slate-950 font-black text-sm comic-border cursor-pointer transition-transform hover:scale-[1.01]"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" /> {tr('menu.resumeMatch', language)} (Ronda {savedMatch.roundCount} · Turno {savedMatch.turnCount})
            </button>
          )}
          {/* Big Prominent Primary CTA: PLAY / JUGAR */}
          <button
            type="button"
            onMouseEnter={() => soundEngine.playUiHover()}
            onClick={() => {
              soundEngine.playUiClick();
              startQuickMatch();
            }}
            className="w-full flex flex-col items-center justify-center py-4 px-6 rounded-2xl bg-gradient-to-b from-emerald-400 via-emerald-500 to-green-600 hover:from-emerald-300 hover:to-green-500 text-slate-950 font-black text-xl sm:text-2xl comic-border shadow-[0_6px_24px_rgba(16,185,129,0.4)] cursor-pointer transition-all duration-150 hover:scale-[1.025] active:scale-[0.98]"
          >
            <span className="inline-flex items-center gap-2.5 tracking-wide">
              <Play className="w-6 h-6 fill-slate-950" aria-hidden="true" /> {tr('menu.play', language)} · {tr('menu.quickMatch', language)}
            </span>
            <span className="text-[0.7rem] font-extrabold text-emerald-950/90 mt-0.5">
              {tr('menu.quickMatchSub', language)}
            </span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onMouseEnter={() => soundEngine.playUiHover()}
              onClick={() => {
                soundEngine.playUiClick();
                setScreen('online');
              }}
              className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-gradient-to-b from-sky-400 to-indigo-500 hover:from-sky-300 hover:to-indigo-400 text-slate-950 font-black text-sm sm:text-base comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <Globe className="w-5 h-5 shrink-0" aria-hidden="true" /> {tr('menu.online', language)}
            </button>

            <button
              type="button"
              onMouseEnter={() => soundEngine.playUiHover()}
              onClick={() => {
                soundEngine.playUiClick();
                startDailyChallenge();
              }}
              className="flex flex-col items-center justify-center py-2.5 px-4 rounded-2xl bg-gradient-to-b from-fuchsia-400 to-purple-600 hover:from-fuchsia-300 hover:to-purple-500 text-white font-black text-sm comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <span className="inline-flex items-center gap-1.5 text-sm sm:text-base">
                <Calendar className="w-4 h-4" aria-hidden="true" /> {tr('menu.daily', language)} ({todayKey.slice(5)})
              </span>
              <span className="text-[0.65rem] font-bold text-purple-100">
                {dailyRecord?.completed
                  ? `🏆 ${dailyRecord.bestScore} pts`
                  : tr('menu.dailySub', language)}
              </span>
            </button>
          </div>

          <button
            type="button"
            onMouseEnter={() => soundEngine.playUiHover()}
            onClick={() => {
              soundEngine.playUiClick();
              setScreen('setup');
            }}
            className="w-full flex items-center justify-center gap-3 py-3 short:py-2.5 px-4 min-[400px]:px-6 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 hover:from-amber-200 hover:to-amber-400 text-slate-950 font-black text-base comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
          >
            <Sliders className="w-5 h-5" aria-hidden="true" /> {tr('menu.customMatch', language)}
          </button>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 short:pt-0">
            <button
              type="button"
              onClick={startTutorial}
              className="relative flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-slate-900/90 hover:bg-emerald-700 text-white font-extrabold text-xs comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02]"
              title="Tutorial jugable de 1 minuto"
            >
              <GraduationCap className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" /> {tr('menu.tutorial', language)}
              {!tutorialDone && (
                <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[0.5625rem] font-black border border-slate-950">
                  1 min
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTypeChartOpen(true)}
              className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-slate-900/90 hover:bg-indigo-600 text-white font-extrabold text-xs comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02]"
            >
              <BookOpen className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" /> {tr('menu.bestiary', language)}
            </button>

            <button
              type="button"
              onClick={() => setAchievementsOpen(true)}
              className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-slate-900/90 hover:bg-amber-600 text-white font-extrabold text-xs comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02]"
            >
              <Award className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" /> {tr('menu.achievements', language)} ({trainerProfile.unlockedAchievements.length}/{ACHIEVEMENTS.length})
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-slate-900/90 hover:bg-slate-800 text-white font-extrabold text-xs comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02]"
            >
              <Settings className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" /> {tr('menu.settings', language)}
            </button>
          </div>
          </div>

          {/* Daily & Weekly Missions Pass with Claimable Real XP Rewards */}
          <div className="mt-2 short:mt-0 bg-slate-950/88 rounded-2xl p-3 border border-slate-700/80 text-left space-y-1.5">
            <div className="flex items-center justify-between text-[0.6875rem] font-black uppercase text-amber-300">
              <span>{tr('menu.missionsTitle', language)}</span>
              <span className="text-slate-400">
                {missions.filter((m) => missionProgress[m.id]?.completed).length}/{missions.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 short:grid-cols-1 gap-1.5">
              {missions.map((m) => {
                const prog = missionProgress[m.id];
                const cur = prog?.current ?? 0;
                const done = Boolean(prog?.completed);
                const claimed = Boolean(prog?.claimed);
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[0.6875rem] ${
                      done
                        ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                        : 'bg-slate-900/80 border-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-black truncate flex items-center gap-1">
                        {done && <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />}
                        <span>{m.title}</span>
                      </div>
                      <div className="text-[0.625rem] text-slate-400 truncate">{m.description}</div>
                    </div>
                    {done && !claimed ? (
                      <button
                        type="button"
                        onClick={() => {
                          claimMission(m.id);
                          setMissionRefresh((v) => v + 1);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[0.625rem] font-black shrink-0 cursor-pointer"
                      >
                        <Gift className="w-3 h-3" aria-hidden="true" /> {m.rewardLabel}
                      </button>
                    ) : claimed ? (
                      <span className="text-[0.625rem] font-black text-emerald-400 shrink-0">
                        {tr('menu.claimed', language)}
                      </span>
                    ) : (
                      <span className="text-[0.625rem] font-black tabular-nums text-amber-300 shrink-0">
                        {cur}/{m.target}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}

function createDemoEngine(renderer: CanvasRenderer): GameEngine {
  const engine = new GameEngine(
    {
      teams: [
        {
          id: 'demo_1',
          name: 'Kanto Demo',
          color: TEAM_PALETTE[0],
          controller: 'ai_trainer',
          members: [
            { name: 'Charizorm', skinId: 'charizorm' },
            { name: 'Pikaworm', skinId: 'pikaworm' },
          ],
        },
        {
          id: 'demo_2',
          name: 'Johto Demo',
          color: TEAM_PALETTE[1],
          controller: 'ai_trainer',
          members: [
            { name: 'Blastworm', skinId: 'blastworm' },
            { name: 'Gengworm', skinId: 'gengworm' },
          ],
        },
      ],
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 424242,
      turnTime: 18,
      suddenDeathTurn: 5,
      crateFrequency: 2,
      demoMode: true,
    },
    {
      onEvent: (ev) => renderer.handleEngineEvent(ev),
      onTerrainRegionDirty: (rect, scorch) =>
        renderer.handleTerrainRegionDirty(engine.terrain, rect, scorch),
    },
  );
  renderer.syncTerrain(engine);
  return engine;
}
