import { useEffect, useMemo, useRef } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Globe,
  GraduationCap,
  Play,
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
import { hasCompletedTutorial } from '../data/tutorial';
import { WEAPONS } from '../data/weapons';
import { GameEngine } from '../engine/GameEngine';
import { CanvasRenderer } from '../renderer/CanvasRenderer';
import { spriteLoader } from '../renderer/SpriteLoader';
import { TEAM_PALETTE, useGameStore } from '../store/useGameStore';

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
  const startDailyChallenge = useGameStore((s) => s.startDailyChallenge);
  const startTutorial = useGameStore((s) => s.startTutorial);
  // Never auto-started: it's only a button, with a "1 min" tag until it has been done once
  const tutorialDone = useMemo(() => hasCompletedTutorial(), []);
  const setScreen = useGameStore((s) => s.setScreen);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const dailyRecord = useMemo(() => getTodayDailyRecord(), []);
  const missions = useMemo(() => buildDailyMissions(), []);
  const missionProgress = useMemo(() => loadMissionProgress(), []);

  useEffect(() => {
    spriteLoader.preloadAll();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const { engine, renderer } = getOrCreateDemoEngine();
    let logicalW = window.innerWidth;
    let logicalH = window.innerHeight;
    // Render scenic blurred/dimmed menu background at 0.75 DPR max (4x less GPU fill-rate!)
    let dpr = Math.min(0.75, window.devicePixelRatio || 1);

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      logicalW = Math.max(1, Math.round(r.width || window.innerWidth));
      logicalH = Math.max(1, Math.round(r.height || window.innerHeight));
      dpr = Math.min(0.75, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(logicalW * dpr));
      canvas.height = Math.max(1, Math.round(logicalH * dpr));
      engine.camera.setViewport(logicalW, logicalH);
    };
    resize();
    window.addEventListener('resize', resize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    resizeObserver?.observe(canvas);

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
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider comic-border-sm mb-3 short:mb-2">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> Edición Armageddon 2D
        </div>

        <h1 className="text-[clamp(2.5rem,15vw,4.5rem)] short:text-5xl font-black tracking-tight comic-outline leading-none">
          <span className="text-amber-300">POKÉ</span>
          <span className="text-rose-500">WORMS</span>
        </h1>
        <p className="mt-3 short:mt-2 text-xs min-[400px]:text-sm sm:text-base font-bold text-slate-100 bg-slate-950/75 px-4 py-1.5 rounded-full border border-slate-700/80">
          Artillería 2D destructible · {POKEMON_SKINS.length} Poké-Worms · {WEAPONS.length} Armas · Combos & Clima
        </p>

        <div className="mt-5 short:mt-3 w-full space-y-2.5 short:space-y-0 short:grid short:grid-cols-2 short:gap-3 short:items-start">
          <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 short:grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={startQuickMatch}
              className="flex items-center justify-center gap-2.5 py-3.5 short:py-2.5 px-5 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-slate-950 font-black text-base min-[400px]:text-lg comic-border cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <Play className="w-5 h-5 fill-slate-950" aria-hidden="true" /> Partida Rápida
            </button>

            <button
              type="button"
              onClick={startDailyChallenge}
              className="flex flex-col items-center justify-center py-2.5 px-4 rounded-2xl bg-gradient-to-b from-fuchsia-400 to-purple-600 hover:from-fuchsia-300 hover:to-purple-500 text-white font-black text-sm comic-border cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <span className="inline-flex items-center gap-1.5 text-base">
                <Calendar className="w-4 h-4" aria-hidden="true" /> Reto Diario ({todayKey.slice(5)})
              </span>
              <span className="text-[0.6875rem] font-bold text-purple-100">
                {dailyRecord?.completed
                  ? `🏆 Récord hoy: ${dailyRecord.bestScore} pts`
                  : 'Misma semilla para todos'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setScreen('online')}
            className="w-full flex items-center justify-center gap-3 py-3.5 short:py-2.5 px-4 min-[400px]:px-6 rounded-2xl bg-gradient-to-b from-sky-400 to-indigo-500 hover:from-sky-300 hover:to-indigo-400 text-slate-950 font-black text-base min-[400px]:text-lg comic-border cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
          >
            <Globe className="w-5 h-5" aria-hidden="true" /> Multijugador Online (1v1 · 4v4)
          </button>

          <button
            type="button"
            onClick={() => setScreen('setup')}
            className="w-full flex items-center justify-center gap-3 py-3.5 short:py-2.5 px-4 min-[400px]:px-6 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 hover:from-amber-200 hover:to-amber-400 text-slate-950 font-black text-base min-[400px]:text-lg comic-border cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
          >
            <Sliders className="w-5 h-5" aria-hidden="true" /> Configurar Partida & Draft
          </button>

          <div className="grid grid-cols-3 gap-2 min-[400px]:gap-2.5 pt-1 short:pt-0">
            <button
              type="button"
              onClick={startTutorial}
              className="relative flex items-center justify-center gap-2 py-3 short:py-2 px-2 min-[400px]:px-4 rounded-2xl bg-slate-900/90 hover:bg-emerald-700 text-white font-extrabold text-xs min-[400px]:text-sm comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
              title="Tutorial jugable de 1 minuto"
            >
              <GraduationCap className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" /> Tutorial
              {!tutorialDone && (
                <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[0.5625rem] font-black border border-slate-950">
                  1 min
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTypeChartOpen(true)}
              className="flex items-center justify-center gap-2 py-3 short:py-2 px-2 min-[400px]:px-4 rounded-2xl bg-slate-900/90 hover:bg-indigo-600 text-white font-extrabold text-xs min-[400px]:text-sm comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <BookOpen className="w-4 h-4 text-sky-300" aria-hidden="true" /> Pokédex & Tipos
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center justify-center gap-2 py-3 short:py-2 px-2 min-[400px]:px-4 rounded-2xl bg-slate-900/90 hover:bg-slate-800 text-white font-extrabold text-xs min-[400px]:text-sm comic-border cursor-pointer transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <Settings className="w-4 h-4 text-amber-300" aria-hidden="true" /> Ajustes y Controles
            </button>
          </div>
          </div>

          {/* Daily & Weekly Missions Strip */}
          <div className="mt-2 short:mt-0 bg-slate-950/88 rounded-2xl p-3 border border-slate-700/80 text-left space-y-1.5">
            <div className="flex items-center justify-between text-[0.6875rem] font-black uppercase text-amber-300">
              <span>🎯 Misiones Diarias y Semanales</span>
              <span className="text-slate-400">
                {missions.filter((m) => missionProgress[m.id]?.completed).length}/{missions.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 short:grid-cols-1 gap-1.5">
              {missions.map((m) => {
                const prog = missionProgress[m.id];
                const cur = prog?.current ?? 0;
                const done = Boolean(prog?.completed);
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
                        {done && <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />}
                        <span>{m.title}</span>
                      </div>
                      <div className="text-[0.625rem] text-slate-400 truncate">{m.description}</div>
                    </div>
                    <span className="text-[0.625rem] font-black tabular-nums text-amber-300 shrink-0">
                      {cur}/{m.target}
                    </span>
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
