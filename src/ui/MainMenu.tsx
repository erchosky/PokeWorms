import { ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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
  getTrainerTitle,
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
        .join(` ${tr('menu.and', language)} `)
    : null;

  // One shared open/closed state for the mission pass (it moves column on landscape phones)
  const isShort = useIsShortViewport();
  const [missionsOpen, setMissionsOpen] = useState(loadMissionsOpen);
  const toggleMissions = () => {
    setMissionsOpen((prev) => {
      const next = !prev;
      try {
        globalThis.localStorage?.setItem(MISSIONS_OPEN_KEY, next ? '1' : '0');
      } catch {
        // Private mode / quota: the toggle still works for this visit
      }
      return next;
    });
  };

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
        if (!document.hidden && !store.typeChartOpen && !store.settingsOpen && !store.achievementsOpen) {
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

  // The click sound comes from the global listener (uiClickFeedback), like every other button
  const click = (fn: () => void) => () => {
    fn();
  };
  /** Launching a match from a tap: also go fullscreen on phones/tablets (Android). */
  const launch = (fn: () => void) => () => {
    autoFullscreenOnTouch();
    fn();
  };

  const achievementCount = trainerProfile.unlockedAchievements.filter((id) =>
    ACHIEVEMENTS.some((a) => a.id === id),
  ).length;

  const missionsPass = (
    <MissionsPass
      missions={missions}
      missionProgress={missionProgress}
      open={missionsOpen}
      onToggle={toggleMissions}
      onClaim={(id) => {
        claimMission(id);
        setMissionRefresh((v) => v + 1);
      }}
      language={language}
    />
  );

  return (
    <div className="relative w-full h-full overflow-hidden flex items-center justify-center">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full block"
      />
      {/* Dim + vignette: keeps the scenic background alive while the menu stays readable */}
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/55 via-slate-950/35 to-slate-950/80" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(2,6,23,0.55)_100%)]" />

      {/* Scrollable layer: menu never gets clipped on short/narrow screens (phones, landscape, split-screen) */}
      <div className="absolute inset-0 z-10 overflow-y-auto overscroll-contain custom-scroll safe-screen flex">
        <div className="menu-zoom animate-fade-in-up relative w-full max-w-[25rem] short:max-w-[44rem] m-auto grid grid-cols-1 short:grid-cols-[minmax(0,0.82fr)_minmax(0,1fr)] gap-2.5 short:gap-4 items-center">
          {/* ===== Brand + trainer progress (+ missions in landscape phones) ===== */}
          <div className="flex flex-col items-center text-center gap-2 min-w-0">
            <h1 className="sr-only">PokéWorms</h1>
            <PokeWormsLogo className="h-14 sm:h-[4.5rem] short:h-12 w-auto drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]" />
            <LoadingProgressBar />

            <button
              type="button"
              onClick={click(() => setAchievementsOpen(true))}
              className="w-full flex flex-col gap-1 px-3 py-1.5 rounded-xl bg-slate-950/85 hover:bg-slate-900/95 border border-white/10 hover:border-white/20 cursor-pointer transition-colors text-left"
              title={tr('menu.profileTitle', language)}
            >
              <div className="flex items-center gap-2 w-full">
                <span className="px-1.5 py-px rounded-md bg-amber-400 text-slate-950 font-black text-[0.625rem] shrink-0">
                  NV {lvInfo.level}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                    style={{ width: `${Math.round(lvInfo.progressRatio * 100)}%` }}
                  />
                </div>
                <span className="text-[0.625rem] font-black text-slate-300 tabular-nums shrink-0">
                  {lvInfo.currentLevelXp}/{lvInfo.nextLevelXp} XP
                </span>
              </div>
              <span className="text-[0.625rem] font-bold text-slate-400 truncate">
                <span className="text-amber-300 font-black">{getTrainerTitle(lvInfo.level, language)}</span>
                <span className="text-slate-600"> · </span>
                {nextUnlock ? (
                  <>
                    <Lock className="inline w-2.5 h-2.5 -mt-0.5 mr-1 text-amber-300" aria-hidden="true" />
                    Nv {nextUnlock.level} {tr('menu.unlocks', language)}:{' '}
                    <span className="text-amber-200">{nextUnlockNames}</span>
                    <span className="text-slate-500"> · {unlockedOfflineCount}/{POKEMON_SKINS.length}</span>
                  </>
                ) : unlockedOfflineCount < POKEMON_SKINS.length ? (
                  <>
                    🏆 {language === 'en' ? 'More Poké-Worms in Achievements' : 'Más Poké-Worms en Logros'}
                    <span className="text-slate-500"> · {unlockedOfflineCount}/{POKEMON_SKINS.length}</span>
                  </>
                ) : (
                  <span className="text-emerald-300">
                    {tr('menu.collectionDone', language)} {POKEMON_SKINS.length}/{POKEMON_SKINS.length} Poké-Worms
                  </span>
                )}
              </span>
            </button>

            {isShort && missionsPass}
          </div>

          {/* ===== Actions ===== */}
          <div className="w-full flex flex-col gap-2 min-w-0">
            {view === 'home' ? (
              <>
                {savedMatch && (
                  <button
                    type="button"
                    onClick={launch(() => resumeSavedLocalMatch())}
                    className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-gradient-to-b from-cyan-300 to-sky-500 text-slate-950 font-black text-[0.8125rem] ${TACTILE} ${EDGE}`}
                  >
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" /> {tr('menu.resumeMatch', language)} ·{' '}
                    {tr('hud.round', language)} {savedMatch.roundCount}
                  </button>
                )}

                {/* Primary CTA */}
                <button
                  type="button"
                  onMouseEnter={() => soundEngine.playUiHover()}
                  onClick={launch(startQuickMatch)}
                  className={`w-full flex flex-col items-center justify-center py-2.5 short:py-2 px-4 rounded-2xl bg-gradient-to-b from-emerald-300 via-emerald-400 to-green-600 text-slate-950 font-black ${TACTILE} border-[2.5px] border-[#141416] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_3px_0_#141416,0_10px_26px_-8px_rgba(16,185,129,0.65)]`}
                >
                  <span className="inline-flex items-center gap-2 text-lg sm:text-xl tracking-wide leading-none">
                    <Play className="w-[1.1em] h-[1.1em] fill-slate-950" aria-hidden="true" /> {tr('menu.play', language)}
                  </span>
                  <span className="text-[0.625rem] font-extrabold text-emerald-950/85 mt-1 leading-none">
                    {tr('menu.quickMatch', language)} · {tr('menu.quickMatchSub', language)}
                  </span>
                </button>

                {/* Game modes */}
                <div className="grid grid-cols-3 gap-1.5">
                  <ModeCard
                    icon={<Users className="w-4 h-4" aria-hidden="true" />}
                    title={tr('menu.online', language)}
                    subtitle={tr('menu.onlineSub', language)}
                    className="from-sky-300 to-indigo-500 text-slate-950"
                    subClassName="text-indigo-950/80"
                    onClick={click(() => setView('multiplayer'))}
                  />
                  <ModeCard
                    icon={<Calendar className="w-4 h-4" aria-hidden="true" />}
                    title={tr('menu.daily', language)}
                    subtitle={
                      dailyRecord?.completed
                        ? `🏆 ${dailyRecord.bestScore} pts`
                        : `${todayKey.slice(8)}/${todayKey.slice(5, 7)} · ${tr('menu.dailySub', language)}`
                    }
                    className="from-fuchsia-400 to-purple-600 text-white"
                    subClassName="text-purple-100/90"
                    onClick={launch(startDailyChallenge)}
                  />
                  <ModeCard
                    icon={<Sliders className="w-4 h-4" aria-hidden="true" />}
                    title={tr('menu.customShort', language)}
                    subtitle={tr('menu.customSub', language)}
                    tooltip={tr('menu.customMatch', language)}
                    className="from-amber-200 to-amber-500 text-slate-950"
                    subClassName="text-amber-950/80"
                    onClick={click(() => setScreen('setup'))}
                  />
                </div>

                {/* Secondary navigation */}
                <div className="grid grid-cols-4 gap-1.5">
                  <NavButton
                    icon={<GraduationCap className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />}
                    label={tr('menu.tutorial', language)}
                    badge={!tutorialDone ? '1 min' : undefined}
                    onClick={launch(startTutorial)}
                    title="Tutorial jugable de 1 minuto"
                  />
                  <NavButton
                    icon={<BookOpen className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />}
                    label="Pokédex"
                    onClick={click(() => setTypeChartOpen(true))}
                    title={tr('menu.pokedex', language)}
                  />
                  <NavButton
                    icon={<Award className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />}
                    label={tr('menu.achievements', language)}
                    sub={`${achievementCount}/${ACHIEVEMENTS.length}`}
                    onClick={click(() => setAchievementsOpen(true))}
                  />
                  <NavButton
                    icon={<Settings className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />}
                    label={tr('menu.settings', language)}
                    onClick={click(() => setSettingsOpen(true))}
                  />
                </div>

                <FullscreenTip />

                {!isShort && missionsPass}
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={click(() => setView('home'))}
                    aria-label={tr('menu.back', language)}
                    className={`p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-white cursor-pointer ${TACTILE} border-2 border-[#141416] shadow-[0_2px_0_#141416]`}
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <h2 className="text-lg sm:text-xl font-black text-white comic-outline-sm">
                    {tr('menu.online', language)}
                  </h2>
                </div>

                <MultiplayerOption
                  autoFocus
                  icon={<Smartphone className="w-5 h-5" aria-hidden="true" />}
                  title={tr('menu.mpOfflineTitle', language)}
                  subtitle={tr('menu.mpOfflineSub', language)}
                  className="from-amber-200 to-orange-500"
                  onClick={click(openLocalMultiplayerSetup)}
                />
                <MultiplayerOption
                  icon={<Globe className="w-5 h-5" aria-hidden="true" />}
                  title={tr('menu.mpOnlineTitle', language)}
                  subtitle={tr('menu.mpOnlineSub', language)}
                  className="from-sky-300 to-indigo-500"
                  onClick={click(() => setScreen('online'))}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Thick comic outline + drop edge (as utilities, so extra shadows can stack on top). */
const EDGE = 'border-2 border-[#141416] shadow-[inset_0_2px_0_rgba(255,255,255,0.35),0_3px_0_#141416]';
/** Press feel: lifts on hover, sinks on press. */
const TACTILE =
  'cursor-pointer transition-[transform,filter] duration-150 hover:brightness-110 hover:-translate-y-px active:translate-y-0.5 active:brightness-95 motion-reduce:transform-none';

function ModeCard({
  icon,
  title,
  subtitle,
  tooltip,
  className,
  subClassName,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  tooltip?: string;
  className: string;
  subClassName: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={tooltip}
      onMouseEnter={() => soundEngine.playUiHover()}
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-0.5 py-2 short:py-1.5 px-1 rounded-xl bg-gradient-to-b font-black min-w-0 ${TACTILE} ${EDGE} ${className}`}
    >
      {icon}
      <span className="text-[0.75rem] lg:text-[0.8125rem] tracking-tight leading-tight truncate max-w-full">{title}</span>
      <span className={`text-[0.5625rem] font-bold leading-tight line-clamp-2 ${subClassName}`}>{subtitle}</span>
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
      className="relative flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg bg-slate-950/85 hover:bg-slate-800/95 border border-white/10 hover:border-white/25 text-white font-extrabold text-[0.6875rem] cursor-pointer transition-colors min-w-0"
    >
      {icon}
      <span className="truncate">{label}</span>
      {(badge ?? sub) && (
        <span
          className={`absolute -top-1.5 -right-1 px-1 py-px rounded-full text-[0.5rem] font-black tabular-nums leading-tight border ${
            badge
              ? 'bg-emerald-400 text-slate-950 border-slate-950'
              : 'bg-slate-800 text-amber-300 border-slate-600'
          }`}
        >
          {badge ?? sub}
        </span>
      )}
    </button>
  );
}

function MultiplayerOption({
  icon,
  title,
  subtitle,
  className,
  autoFocus,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  className: string;
  autoFocus?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      autoFocus={autoFocus}
      onMouseEnter={() => soundEngine.playUiHover()}
      onClick={onClick}
      className={`w-full flex items-center gap-3 p-2.5 rounded-xl bg-gradient-to-b text-slate-950 text-left ${TACTILE} ${EDGE} ${className}`}
    >
      <span className="w-9 h-9 rounded-lg bg-slate-950/15 flex items-center justify-center shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block font-black text-[0.9375rem] leading-tight">{title}</span>
        <span className="block text-[0.6875rem] font-bold text-slate-950/75 leading-snug">{subtitle}</span>
      </span>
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

/** Same breakpoint as the `short:` Tailwind variant (phones in landscape). */
const SHORT_QUERY = '(max-height: 520px)';

function useIsShortViewport(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const mq = window.matchMedia(SHORT_QUERY);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(SHORT_QUERY).matches,
    () => false,
  );
}

function MissionsPass({
  missions,
  missionProgress,
  open,
  onToggle,
  onClaim,
  language,
}: {
  missions: ReturnType<typeof buildDailyMissions>;
  missionProgress: ReturnType<typeof loadMissionProgress>;
  open: boolean;
  onToggle: () => void;
  onClaim: (id: string) => void;
  language: Parameters<typeof tr>[1];
}) {
  const doneCount = missions.filter((m) => missionProgress[m.id]?.completed).length;
  const claimable = missions.filter(
    (m) => missionProgress[m.id]?.completed && !missionProgress[m.id]?.claimed,
  ).length;

  return (
    <div className="w-full bg-slate-950/85 rounded-xl border border-white/10 text-left overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 cursor-pointer hover:bg-slate-900/70"
      >
        <span className="text-[0.625rem] font-black uppercase tracking-wide text-amber-300 inline-flex items-center gap-1.5">
          <Gift className="w-3 h-3" aria-hidden="true" /> {tr('menu.missionsTitle', language)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {claimable > 0 && (
            <span className="px-1.5 py-px rounded-md bg-amber-400 text-slate-950 text-[0.5625rem] font-black animate-pulse">
              {claimable} {tr('menu.missionsPending', language)}
            </span>
          )}
          <span className="text-[0.625rem] font-black text-slate-400 tabular-nums">
            {doneCount}/{missions.length}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>
      {open && (
        <div className="grid grid-cols-1 sm:grid-cols-2 short:grid-cols-1 gap-1 px-2 pb-2">
          {missions.map((m) => {
            const prog = missionProgress[m.id];
            const cur = prog?.current ?? 0;
            const done = Boolean(prog?.completed);
            const claimed = Boolean(prog?.claimed);
            return (
              <div
                key={m.id}
                className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-[0.625rem] ${
                  done
                    ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
                    : 'bg-slate-900/80 border-slate-800 text-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-black truncate flex items-center gap-1">
                    {done && <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />}
                    <span className="truncate">{m.title}</span>
                  </div>
                  <div className="text-[0.5625rem] text-slate-400 leading-snug">{m.description}</div>
                </div>
                {done && !claimed ? (
                  <button
                    type="button"
                    onClick={() => onClaim(m.id)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 text-[0.5625rem] font-black shrink-0 cursor-pointer"
                  >
                    <Gift className="w-2.5 h-2.5" aria-hidden="true" /> {m.rewardLabel}
                  </button>
                ) : claimed ? (
                  <span className="text-[0.5625rem] font-black text-emerald-400 shrink-0">
                    {tr('menu.claimed', language)}
                  </span>
                ) : (
                  <span className="text-[0.5625rem] font-black tabular-nums text-amber-300 shrink-0">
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
