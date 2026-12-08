import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Gift,
  Globe,
  GraduationCap,
  Lock,
  Play,
  RotateCw,
  Settings,
  Sliders,
  Smartphone,
  Users,
} from 'lucide-react';
import {
  buildDailyMissions,
  getTodayDailyRecord,
  getTodayDateKey,
  loadMissionProgress,
} from '../data/missions';
import { POKEMON_SKINS } from '../data/pokemonSkins';
import {
  ACHIEVEMENTS,
  computeLevelFromXp,
  getNextSkinUnlock,
  getUnlockedOfflineSkins,
} from '../data/progression';
import { hasCompletedTutorial } from '../data/tutorial';
import { GameEngine } from '../engine/GameEngine';
import { loadLocalMatch } from '../engine/MatchPersistence';
import { soundEngine } from '../audio/SoundEngine';
import { tr } from '../i18n';
import { CanvasRenderer } from '../renderer/CanvasRenderer';
import { spriteLoader } from '../renderer/SpriteLoader';
import { TEAM_PALETTE, useGameStore } from '../store/useGameStore';
import { qualityProfile } from '../renderer/graphicsQuality';
import { PokeWormsLogo } from './AssetIcons';
import { autoFullscreenOnTouch } from './fullscreen';
import { FullscreenTip } from './FullscreenTip';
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
  const trainerProfile = useGameStore((s) => s.trainerProfile);
  const claimMission = useGameStore((s) => s.claimMission);
  const language = useGameStore((s) => s.language);
  const openLocalMultiplayerSetup = useGameStore((s) => s.openLocalMultiplayerSetup);
  const [view, setView] = useState<'home' | 'multiplayer'>('home');

  // Always on: navigation is scoped to the front-most dialog, so menu modals work with a pad too.
  // Back (B / Esc) leaves the multiplayer sub-menu.
  useMenuGamepadNav(true, view === 'multiplayer' ? () => setView('home') : undefined);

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
  const nextUnlock = getNextSkinUnlock(trainerProfile);
  const nextUnlockNames = nextUnlock
    ? nextUnlock.skins
        .map((id) => POKEMON_SKINS.find((sk) => sk.id === id)?.name ?? id)
        .join(' y ')
    : null;

  useEffect(() => {
    spriteLoader.preloadAll();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const { engine, renderer } = getOrCreateDemoEngine();
    let logicalW = window.innerWidth;
    let logicalH = window.innerHeight;
    // Scenic menu background: resolution & frame rate follow the graphics preset
    const menuDpr = () =>
      Math.min(qualityProfile(useGameStore.getState().particleQuality).menuDpr, window.devicePixelRatio || 1);
    let dpr = menuDpr();

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(r.width || window.innerWidth));
      const nextH = Math.max(1, Math.round(r.height || window.innerHeight));
      const nextDpr = menuDpr();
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
          if (frameAccum >= 1 / qualityProfile(store.particleQuality).menuFps) {
            if (menuDpr() !== dpr) resize();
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

  const click = (fn: () => void) => () => {
    soundEngine.playUiClick();
    fn();
  };
  /** Launching a match from a tap: also go fullscreen on phones/tablets (Android). */
  const launch = (fn: () => void) => () => {
    autoFullscreenOnTouch();
    soundEngine.playUiClick();
    fn();
  };

  return (
    <div className="relative w-full h-full overflow-hidden flex items-center justify-center">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full block"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-slate-950/45 to-slate-950/85" />

      {/* Scrollable layer: menu never gets clipped on short/narrow screens (phones, landscape, split-screen) */}
      <div className="absolute inset-0 z-10 overflow-y-auto overscroll-contain custom-scroll safe-screen flex">
        <div className="animate-fade-in-up relative w-full max-w-xl short:max-w-4xl m-auto grid grid-cols-1 short:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] gap-3 short:gap-5 items-start">
          {/* ===== Brand + trainer progress (+ missions in landscape phones) ===== */}
          <div className="flex flex-col items-center text-center gap-2 min-w-0">
            <h1 className="sr-only">PokéWorms</h1>
            <PokeWormsLogo className="h-20 sm:h-28 short:h-14 w-auto" />
            <LoadingProgressBar />

            <button
              type="button"
              onClick={() => setAchievementsOpen(true)}
              className="w-full max-w-sm flex flex-col gap-1 px-3.5 py-2 rounded-2xl bg-slate-950/88 hover:bg-slate-900 border border-slate-700/90 cursor-pointer transition-colors text-left"
              title="Ver logros, progresión y desbloqueos"
            >
              <div className="flex items-center gap-2.5 w-full">
                <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-black text-xs shrink-0">
                  NV {lvInfo.level}
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-800 border border-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-emerald-400"
                    style={{ width: `${Math.round(lvInfo.progressRatio * 100)}%` }}
                  />
                </div>
                <span className="text-[0.6875rem] font-black text-slate-200 tabular-nums shrink-0">
                  {lvInfo.currentLevelXp}/{lvInfo.nextLevelXp} XP
                </span>
              </div>
              <span className="text-[0.65rem] font-bold text-slate-300 truncate">
                {nextUnlock ? (
                  <>
                    <Lock className="inline w-3 h-3 -mt-0.5 mr-1 text-amber-300" aria-hidden="true" />
                    Nv {nextUnlock.level} desbloquea:{' '}
                    <span className="text-amber-200">{nextUnlockNames}</span>
                    <span className="text-slate-500"> · {unlockedOfflineCount}/{POKEMON_SKINS.length}</span>
                  </>
                ) : (
                  <span className="text-emerald-300">¡Colección completa! {POKEMON_SKINS.length}/{POKEMON_SKINS.length} Poké-Worms</span>
                )}
              </span>
            </button>

            <div className="hidden short:block w-full">
              <MissionsPass
                missions={missions}
                missionProgress={missionProgress}
                onClaim={(id) => {
                  claimMission(id);
                  setMissionRefresh((v) => v + 1);
                }}
                language={language}
              />
            </div>
          </div>

          {/* ===== Actions ===== */}
          <div className="w-full space-y-2.5 min-w-0">
            {view === 'home' ? (
              <>
                {savedMatch && (
                  <button
                    type="button"
                    onClick={launch(() => resumeSavedLocalMatch())}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-gradient-to-b from-cyan-400 to-sky-600 hover:from-cyan-300 hover:to-sky-500 text-slate-950 font-black text-sm comic-border cursor-pointer transition-transform hover:scale-[1.01]"
                  >
                    <RotateCw className="w-4 h-4" aria-hidden="true" /> {tr('menu.resumeMatch', language)} · Ronda {savedMatch.roundCount}
                  </button>
                )}

                {/* Primary CTA */}
                <button
                  type="button"
                  onMouseEnter={() => soundEngine.playUiHover()}
                  onClick={launch(startQuickMatch)}
                  className="w-full flex flex-col items-center justify-center py-4 short:py-3 px-6 rounded-2xl bg-gradient-to-b from-emerald-400 via-emerald-500 to-green-600 hover:from-emerald-300 hover:to-green-500 text-slate-950 font-black text-xl sm:text-2xl comic-border shadow-[0_6px_24px_rgba(16,185,129,0.4)] cursor-pointer transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span className="inline-flex items-center gap-2.5 tracking-wide">
                    <Play className="w-6 h-6 fill-slate-950" aria-hidden="true" /> {tr('menu.play', language)}
                  </span>
                  <span className="text-[0.7rem] font-extrabold text-emerald-950/90 mt-0.5">
                    {tr('menu.quickMatch', language)} · {tr('menu.quickMatchSub', language)}
                  </span>
                </button>

                {/* Game modes */}
                <div className="grid grid-cols-3 gap-2">
                  <ModeCard
                    icon={<Users className="w-5 h-5" aria-hidden="true" />}
                    title={tr('menu.online', language)}
                    subtitle={tr('menu.onlineSub', language)}
                    className="from-sky-400 to-indigo-500 hover:from-sky-300 hover:to-indigo-400 text-slate-950"
                    subClassName="text-indigo-950/80"
                    onClick={click(() => setView('multiplayer'))}
                  />
                  <ModeCard
                    icon={<Calendar className="w-5 h-5" aria-hidden="true" />}
                    title={tr('menu.daily', language)}
                    subtitle={
                      dailyRecord?.completed
                        ? `🏆 ${dailyRecord.bestScore} pts`
                        : `${todayKey.slice(8)}/${todayKey.slice(5, 7)} · ${tr('menu.dailySub', language)}`
                    }
                    className="from-fuchsia-400 to-purple-600 hover:from-fuchsia-300 hover:to-purple-500 text-white"
                    subClassName="text-purple-100"
                    onClick={launch(startDailyChallenge)}
                  />
                  <ModeCard
                    icon={<Sliders className="w-5 h-5" aria-hidden="true" />}
                    title={tr('menu.customMatch', language)}
                    subtitle={tr('menu.customSub', language)}
                    className="from-amber-300 to-amber-500 hover:from-amber-200 hover:to-amber-400 text-slate-950"
                    subClassName="text-amber-950/80"
                    onClick={click(() => setScreen('setup'))}
                  />
                </div>

                {/* Secondary navigation */}
                <div className="grid grid-cols-4 gap-2">
                  <NavButton
                    icon={<GraduationCap className="w-4 h-4 text-emerald-300" aria-hidden="true" />}
                    label={tr('menu.tutorial', language)}
                    badge={!tutorialDone ? '1 min' : undefined}
                    onClick={launch(startTutorial)}
                    title="Tutorial jugable de 1 minuto"
                  />
                  <NavButton
                    icon={<BookOpen className="w-4 h-4 text-sky-300" aria-hidden="true" />}
                    label="Pokédex"
                    onClick={click(() => setTypeChartOpen(true))}
                    title="Poké-Worms, tipos y desbloqueos"
                  />
                  <NavButton
                    icon={<Award className="w-4 h-4 text-amber-300" aria-hidden="true" />}
                    label={tr('menu.achievements', language)}
                    sub={`${trainerProfile.unlockedAchievements.filter((id) => ACHIEVEMENTS.some((a) => a.id === id)).length}/${ACHIEVEMENTS.length}`}
                    onClick={click(() => setAchievementsOpen(true))}
                  />
                  <NavButton
                    icon={<Settings className="w-4 h-4 text-slate-300" aria-hidden="true" />}
                    label={tr('menu.settings', language)}
                    onClick={click(() => setSettingsOpen(true))}
                  />
                </div>

                <FullscreenTip />

                <div className="short:hidden">
                  <MissionsPass
                    missions={missions}
                    missionProgress={missionProgress}
                    onClaim={(id) => {
                      claimMission(id);
                      setMissionRefresh((v) => v + 1);
                    }}
                    language={language}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={click(() => setView('home'))}
                    aria-label={tr('menu.back', language)}
                    className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-white comic-border-sm cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <h2 className="text-xl sm:text-2xl font-black text-white comic-outline-sm">
                    {tr('menu.online', language)}
                  </h2>
                </div>

                <button
                  type="button"
                  autoFocus
                  onMouseEnter={() => soundEngine.playUiHover()}
                  onClick={click(openLocalMultiplayerSetup)}
                  className="w-full flex items-center gap-4 p-4 short:p-3 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 hover:from-amber-200 hover:to-orange-400 text-slate-950 text-left comic-border cursor-pointer transition-all duration-150 hover:scale-[1.015] active:scale-[0.98]"
                >
                  <span className="w-12 h-12 rounded-xl bg-slate-950/15 flex items-center justify-center shrink-0">
                    <Smartphone className="w-7 h-7" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-black text-lg sm:text-xl">{tr('menu.mpOfflineTitle', language)}</span>
                    <span className="block text-xs font-bold text-slate-950/80">{tr('menu.mpOfflineSub', language)}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onMouseEnter={() => soundEngine.playUiHover()}
                  onClick={click(() => setScreen('online'))}
                  className="w-full flex items-center gap-4 p-4 short:p-3 rounded-2xl bg-gradient-to-b from-sky-400 to-indigo-500 hover:from-sky-300 hover:to-indigo-400 text-slate-950 text-left comic-border cursor-pointer transition-all duration-150 hover:scale-[1.015] active:scale-[0.98]"
                >
                  <span className="w-12 h-12 rounded-xl bg-slate-950/15 flex items-center justify-center shrink-0">
                    <Globe className="w-7 h-7" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-black text-lg sm:text-xl">{tr('menu.mpOnlineTitle', language)}</span>
                    <span className="block text-xs font-bold text-slate-950/80">{tr('menu.mpOnlineSub', language)}</span>
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ModeCard({
  icon,
  title,
  subtitle,
  className,
  subClassName,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  className: string;
  subClassName: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onMouseEnter={() => soundEngine.playUiHover()}
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-0.5 py-3 short:py-2 px-2 rounded-2xl bg-gradient-to-b font-black comic-border cursor-pointer transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] min-w-0 ${className}`}
    >
      {icon}
      <span className="text-sm sm:text-base leading-tight">{title}</span>
      <span className={`text-[0.625rem] font-bold leading-tight line-clamp-2 ${subClassName}`}>{subtitle}</span>
    </button>
  );
}

function NavButton({
  icon,
  label,
  sub,
  badge,
  title,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  sub?: string;
  badge?: string;
  title?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="relative flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 text-white font-extrabold text-xs comic-border-sm cursor-pointer transition-all duration-150 hover:scale-[1.03] min-w-0"
    >
      {icon}
      <span className="truncate max-w-full">{label}</span>
      {sub && (
        <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-slate-800 text-amber-300 text-[0.5625rem] font-black border border-slate-600 tabular-nums">
          {sub}
        </span>
      )}
      {badge && (
        <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[0.5625rem] font-black border border-slate-950">
          {badge}
        </span>
      )}
    </button>
  );
}

const MISSIONS_OPEN_KEY = 'pokeworms_menu_missions_open_v1';

function loadMissionsOpen(): boolean {
  try {
    return globalThis.localStorage?.getItem(MISSIONS_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function MissionsPass({
  missions,
  missionProgress,
  onClaim,
  language,
}: {
  missions: ReturnType<typeof buildDailyMissions>;
  missionProgress: ReturnType<typeof loadMissionProgress>;
  onClaim: (id: string) => void;
  language: Parameters<typeof tr>[1];
}) {
  const [open, setOpen] = useState(loadMissionsOpen);
  const doneCount = missions.filter((m) => missionProgress[m.id]?.completed).length;
  const claimable = missions.filter(
    (m) => missionProgress[m.id]?.completed && !missionProgress[m.id]?.claimed,
  ).length;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      globalThis.localStorage?.setItem(MISSIONS_OPEN_KEY, next ? '1' : '0');
    } catch {
      // Private mode / quota: the toggle still works for this visit
    }
  };

  return (
    <div className="w-full bg-slate-950/88 rounded-2xl border border-slate-700/80 text-left overflow-hidden">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer hover:bg-slate-900/70"
      >
        <span className="text-[0.6875rem] font-black uppercase text-amber-300 inline-flex items-center gap-1.5">
          <Gift className="w-3.5 h-3.5" aria-hidden="true" /> {tr('menu.missionsTitle', language)}
        </span>
        <span className="inline-flex items-center gap-2">
          {claimable > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[0.625rem] font-black animate-pulse">
              {claimable} {tr('menu.missionsPending', language)}
            </span>
          )}
          <span className="text-[0.6875rem] font-black text-slate-400 tabular-nums">
            {doneCount}/{missions.length}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-300 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>
      {open && (
        <div className="grid grid-cols-1 sm:grid-cols-2 short:grid-cols-1 gap-1.5 px-3 pb-3">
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
                  <div className="text-[0.625rem] text-slate-400 leading-snug">{m.description}</div>
                </div>
                {done && !claimed ? (
                  <button
                    type="button"
                    onClick={() => onClaim(m.id)}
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
      )}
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
