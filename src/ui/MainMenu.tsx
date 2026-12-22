import { memo, ReactNode, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Crosshair,
  Gift,
  Globe,
  GraduationCap,
  Lock,
  Play,
  RotateCw,
  Settings,
  Sliders,
  Skull,
  Smartphone,
  Trophy,
  Users,
} from 'lucide-react';
import {
  buildDailyMissions,
  getActiveDailyStreak,
  getDailyMutator,
  getTodayDailyRecord,
  getTodayDateKey,
  loadMissionProgress,
} from '../data/missions';
import { DailyBoard } from './menu/DailyBoard';
import { StarterTeamToggle } from './menu/StarterTeamToggle';
import { POKEMON_SKINS } from '../data/pokemonSkins';
import {
  ACHIEVEMENTS,
  computeLevelFromXp,
  getNextSkinUnlock,
  getTrainerTitle,
  getUnlockedOfflineSkins,
} from '../data/progression';
import { bestPracticeStars, hasCompletedTutorial } from '../data/tutorial';
import { hasSeasonMedal, storyContinuePoint, storyOverview } from '../data/story/storyProgress';
import {
  chapterBossSkin,
  findStoryLevel,
  getStoryChapter,
  loadStoryLevels,
  storyActForChapter,
  storyLevelsLoaded,
} from '../data/story/storyCampaign';
import { loadLocalMatch } from '../engine/MatchPersistence';
import { soundEngine } from '../audio/SoundEngine';
import { tr } from '../i18n';
import { getMenuHeroUrl } from '../renderer/AssetLoader';
import { useGameStore } from '../store/useGameStore';
import { PokeWormsLogo } from './AssetIcons';
import { autoFullscreenOnTouch } from './fullscreen';
import { FullscreenTip } from './FullscreenTip';
import { JoinByCodeOption } from './JoinByCodeOption';
import { AccountNavButton } from './profile/AccountMenuChip';
import {
  AchievementsModal,
  MatchSetup,
  PauseModal,
  preloadOnlineDestination,
  preloadStoryDestination,
  ProfileModal,
  TypeChartModal,
} from './lazyMenuScreens';
import { useMenuGamepadNav } from './useMenuGamepadNav';
import { SummitLight } from './SummitLight';
import { MenuCharacters } from './MenuCharacters';
import './menu.css';

export function MainMenu() {
  const startQuickMatch = useGameStore((s) => s.startQuickMatch);
  const resumeSavedLocalMatch = useGameStore((s) => s.resumeSavedLocalMatch);
  const startDailyChallenge = useGameStore((s) => s.startDailyChallenge);
  const startPractice = useGameStore((s) => s.startPractice);
  const startTutorial = useGameStore((s) => s.startTutorial);
  const practiceBest = useMemo(() => bestPracticeStars(), []);
  const tutorialDone = useMemo(() => hasCompletedTutorial(), []);
  const setScreen = useGameStore((s) => s.setScreen);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setAchievementsOpen = useGameStore((s) => s.setAchievementsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const trainerProfile = useGameStore((s) => s.trainerProfile);
  const ultra = useGameStore((s) => s.particleQuality === 'ultra');
  const claimMission = useGameStore((s) => s.claimMission);
  const language = useGameStore((s) => s.language);
  const openLocalMultiplayerSetup = useGameStore((s) => s.openLocalMultiplayerSetup);
  const openStory = useGameStore((s) => s.openStory);
  const storyProgress = useGameStore((s) => s.storyProgress);
  const storyTotals = useMemo(() => storyOverview(storyProgress), [storyProgress]);
  const storyStars = { got: storyTotals.stars, max: storyTotals.maxStars };
  const storyNext = useMemo(() => storyContinuePoint(storyProgress), [storyProgress]);
  // The level titles live in the story chunk: fetch it while the menu idles (speeds up opening Historia for everyone)
  const [storyReady, setStoryReady] = useState(storyLevelsLoaded);
  useEffect(() => {
    if (storyReady) return undefined;
    let alive = true;
    const run = () => {
      void loadStoryLevels().then(() => alive && setStoryReady(true), () => undefined);
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(run, { timeout: 1200 });
      return () => {
        alive = false;
        w.cancelIdleCallback?.(id);
      };
    }
    const tid = window.setTimeout(run, 450);
    return () => {
      alive = false;
      window.clearTimeout(tid);
    };
  }, [storyReady]);
  const storyNextLevel = storyReady && storyNext?.levelId ? findStoryLevel(storyNext.levelId) : undefined;
  const storyNextChapter = storyNext ? getStoryChapter(storyNext.chapterId) : undefined;
  const storyNextAct = storyNext ? storyActForChapter(storyNext.chapterId) : undefined;
  const storyNextBossSkin = storyNext ? chapterBossSkin(storyNext.chapterId) : undefined;
  const storyNextBossName = useMemo(
    () =>
      storyNextBossSkin
        ? POKEMON_SKINS.find((sk) => sk.id === storyNextBossSkin)?.name ?? storyNextBossSkin
        : null,
    [storyNextBossSkin],
  );
  const storySeasonMedal = useMemo(() => hasSeasonMedal(storyProgress), [storyProgress]);
  const [view, setView] = useState<'home' | 'multiplayer'>('home');
  const [profileOpen, setProfileOpen] = useState(false);

  // Always on: navigation is scoped to the front-most dialog, so menu modals work with a pad too.
  // Back (B / Esc) leaves the multiplayer sub-menu.
  const guideOpen = useGameStore(s => s.typeChartOpen || s.achievementsOpen);
  const settingsOpen = useGameStore(s => s.settingsOpen);
  useMenuGamepadNav(!settingsOpen, view === 'multiplayer' ? () => setView('home') : undefined);

  // Missions, daily records and streak live in their own (account-synced) saves: re-read them when
  // a claim, a finished match or a cloud merge bumps the revision
  const saveRevision = useGameStore((s) => s.localSaveRevision);
  const savedMatch = useMemo(() => loadLocalMatch(), []);
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const dailyMutator = useMemo(() => getDailyMutator(), []);
  const dailyRecord = useMemo(() => {
    void saveRevision;
    return getTodayDailyRecord();
  }, [saveRevision]);
  const dailyStreak = useMemo(() => {
    void saveRevision;
    return getActiveDailyStreak(todayKey);
  }, [saveRevision, todayKey]);
  const missions = useMemo(() => buildDailyMissions(), []);
  const missionProgress = useMemo(() => {
    void saveRevision;
    return loadMissionProgress();
  }, [saveRevision]);

  const lvInfo = useMemo(() => computeLevelFromXp(trainerProfile.xp), [trainerProfile.xp]);
  const unlockedOfflineCount = useMemo(() => getUnlockedOfflineSkins(trainerProfile).size, [trainerProfile]);
  const nextUnlock = useMemo(() => getNextSkinUnlock(trainerProfile), [trainerProfile]);
  // New players (nothing played, tutorial not done) see the tutorial gently highlighted, never forced
  const newcomer = trainerProfile.matchesPlayed === 0 && !tutorialDone;

  // One shared open/closed state for the mission pass (it moves column on landscape phones)
  const isShort = useIsShortViewport();

  // The click sound comes from the global listener (uiClickFeedback), like every other button
  const click = (fn: () => void) => () => {
    fn();
  };
  /** Launching a match from a tap: also go fullscreen on phones/tablets (Android). */
  const launch = (fn: () => void) => () => {
    autoFullscreenOnTouch();
    fn();
  };
  const handlePlayDaily = useCallback(() => {
    autoFullscreenOnTouch();
    startDailyChallenge();
  }, [startDailyChallenge]);

  const achievementCount = useMemo(() => {
    const unlockedSet = new Set(trainerProfile.unlockedAchievements);
    let n = 0;
    for (const a of ACHIEVEMENTS) if (unlockedSet.has(a.id)) n++;
    return n;
  }, [trainerProfile.unlockedAchievements]);

  const missionsPass = (
    <MissionsPassSection
      missions={missions}
      missionProgress={missionProgress}
      onClaim={claimMission}
      language={language}
      todayKey={todayKey}
      dailyMutator={dailyMutator}
      dailyStreak={dailyStreak}
      dailyRecord={dailyRecord}
      onPlayDaily={handlePlayDaily}
    />
  );

  return (
    <div className="relative w-full h-full overflow-hidden flex items-center justify-center">
      {profileOpen && (
        <Suspense fallback={null}>
          <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
        </Suspense>
      )}
      <div className="summit" aria-hidden="true">
        <SummitLight />
        <PokeWormsLogo className="summit-logo" />
        <div className="summit-stage">
          <div className="summit-shadow" />
          {!isShort && <MenuCharacters paused={profileOpen || settingsOpen || guideOpen} />}
          <img
            src={getMenuHeroUrl('charizorm', ultra)}
            alt=""
            onError={(e) => {
              const fallback = getMenuHeroUrl('charizorm', false);
              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
            }}
          />
          <img
            src={getMenuHeroUrl('pikaworm', ultra)}
            alt=""
            onError={(e) => {
              const fallback = getMenuHeroUrl('pikaworm', false);
              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
            }}
          />
          {Array.from({ length: 14 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 98}%`, animationDelay: `-${i * 0.63}s` }} />
          ))}
        </div>
      </div>

      {/* Scrollable layer: menu never gets clipped on short/narrow screens (phones, landscape, split-screen) */}
      <div className="absolute inset-0 z-10 overflow-y-auto overscroll-contain custom-scroll safe-screen safe-screen-tight-y flex">
        <div className="lobby menu-zoom animate-fade-in-up relative w-full max-w-[25rem] m-auto grid grid-cols-1 items-center">
          {/* ===== Brand + trainer progress (+ missions in landscape phones) ===== */}
          <div className="flex flex-col items-center text-center gap-2 min-w-0">
            <h1 className="sr-only">PokéWorms</h1>
            <PokeWormsLogo className="lobby-logo h-14 sm:h-[4.5rem] short:h-12 w-auto drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]" />

            <button
              type="button"
              onPointerEnter={() => void AchievementsModal.preload()}
              onFocus={() => void AchievementsModal.preload()}
              onClick={click(() => setAchievementsOpen(true))}
              className="trainer w-full flex flex-col gap-1 px-3 py-1.5 rounded-xl bg-slate-950/85 hover:bg-slate-900/95 border border-white/10 hover:border-white/20 cursor-pointer transition-colors text-left"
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
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-px rounded-md bg-slate-900/90 border border-amber-300/50 text-amber-300 text-[0.625rem] font-black tabular-nums shrink-0"
                  title={tr('menu.achievements', language)}
                >
                  <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
                  {achievementCount}/{ACHIEVEMENTS.length}
                </span>
              </div>
              <span className="text-[0.625rem] font-bold text-slate-400 leading-snug">
                <span className="text-amber-300 font-black">{getTrainerTitle(lvInfo.level, language)}</span>
                <span className="text-slate-600"> · </span>
                {nextUnlock && nextUnlock.tickets > 0 ? (
                  <>
                    <span className="text-amber-300 font-black">
                      🎟️ {nextUnlock.tickets} {nextUnlock.tickets === 1 ? 'ticket' : 'tickets'}:{' '}
                      {language === 'en' ? 'pick your next Poké-Worm!' : '¡elige tu próximo Poké-Worm!'}
                    </span>
                    <span className="text-slate-500"> · {unlockedOfflineCount}/{POKEMON_SKINS.length}</span>
                  </>
                ) : nextUnlock && nextUnlock.nextTicketLevel ? (
                  <>
                    <Lock className="inline w-2.5 h-2.5 -mt-0.5 mr-1 text-amber-300" aria-hidden="true" />
                    Nv {nextUnlock.nextTicketLevel}: <span className="text-amber-200">+1 🎟️ {language === 'en' ? 'Capture Ticket' : 'Ticket de Captura'}</span>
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
          <div className="lobby-actions w-full flex flex-col gap-2 min-w-0">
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

                {/* Story shortcut: only once the player has started it (never pushed on anyone) */}
                {storyNext?.started && storyNext.levelId && (
                  <button
                    type="button"
                    onClick={click(() => openStory({ chapterId: storyNext.chapterId, levelId: storyNext.levelId }))}
                    className={`lobby-continue w-full flex items-center gap-2 py-1.5 px-3 rounded-xl bg-gradient-to-b from-lime-300 to-lime-600 text-slate-950 text-left ${TACTILE} ${EDGE}`}
                    title={language === 'en' ? 'Continue the story' : 'Continuar la historia'}
                  >
                    <Skull className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block text-[0.8125rem] font-black truncate">
                        {language === 'en' ? 'Continue' : 'Continuar'}:{' '}
                        {storyNextLevel ? `${storyNextLevel.code} · ${storyNextLevel.title}` : `${language === 'en' ? 'Chapter' : 'Capítulo'} ${storyNext.chapterId} · ${storyNextChapter?.title ?? ''}`}
                      </span>
                      <span className="block text-[0.625rem] font-extrabold text-lime-950/80 truncate">
                        {storyNextBossName
                          ? `${language === 'en' ? 'Next recruit' : 'Siguiente recompensa'}: ${storyNextBossName}`
                          : `${storyTotals.percentLabel} % · ${storyTotals.stars}/${storyTotals.maxStars} ★`}
                        {' · '}
                        {storyTotals.stars}/{storyTotals.maxStars} ★
                      </span>
                    </span>
                    <span className="story-continue-meter shrink-0" aria-hidden="true">
                      <span style={{ width: `${storyTotals.percent}%` }} />
                    </span>
                  </button>
                )}

                {/* Primary CTA */}
                <button
                  type="button"
                  onMouseEnter={() => soundEngine.playUiHover()}
                  onClick={launch(startQuickMatch)}
                  className={`lobby-play w-full flex flex-col items-center justify-center py-2.5 short:py-2 px-4 rounded-2xl bg-gradient-to-b from-emerald-300 via-emerald-400 to-green-600 text-slate-950 font-black ${TACTILE} border-[2.5px] border-[#141416] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_3px_0_#141416,0_10px_26px_-8px_rgba(16,185,129,0.65)]`}
                >
                  <span className="inline-flex items-center gap-2 text-lg sm:text-xl tracking-wide leading-none">
                    <Play className="w-[1.1em] h-[1.1em] fill-slate-950" aria-hidden="true" /> {tr('menu.play', language)}
                  </span>
                  <span className="text-[0.625rem] font-extrabold text-emerald-950/85 mt-1 leading-none">
                    {tr('menu.quickMatch', language)} · {tr('menu.quickMatchSub', language)}
                  </span>
                </button>
                <StarterTeamToggle language={language} />

                {/* Game modes */}
                <div className="lobby-modes grid gap-1.5">
                  <ModeCard
                    className="lobby-story"
                    icon={<Skull className="w-4 h-4" aria-hidden="true" />}
                    title={language === 'en' ? 'Story' : 'Historia'}
                    subtitle={
                      storySeasonMedal
                        ? `🏅 ${language === 'en' ? 'Season 1' : 'Temporada 1'} · ${storyStars.got}/${storyStars.max} ★`
                        : storyNext?.started && storyNextAct
                          ? `${language === 'en' ? 'Act' : 'Acto'} ${storyNextAct.roman} · Cap. ${storyNext.chapterId}${storyNextBossName ? ` · ${storyNextBossName}` : ''}`
                          : language === 'en' ? "Gloomworm's game · Act I" : 'El juego de Gloomworm · Acto I'
                    }
                    portrait={storyNext?.started && storyNextBossSkin ? storyNextBossSkin : 'gloomworm'}
                    onIntent={preloadStoryDestination}
                    onClick={click(openStory)}
                  />
                  <ModeCard
                    className="lobby-online"
                    icon={<Users className="w-4 h-4" aria-hidden="true" />}
                    title={tr('menu.online', language)}
                    subtitle={tr('menu.onlineSub', language)}
                    portrait="blastworm"
                    onIntent={() => {
                      preloadOnlineDestination();
                      void MatchSetup.preload();
                    }}
                    onClick={click(() => {
                      preloadOnlineDestination();
                      setView('multiplayer');
                    })}
                  />
                  <ModeCard
                    className="lobby-daily"
                    icon={<Calendar className="w-4 h-4" aria-hidden="true" />}
                    title={tr('menu.daily', language)}
                    subtitle={
                      dailyRecord?.completed
                        ? `🏆 ${dailyRecord.bestScore} pts${dailyStreak.current > 0 ? ` · 🔥${dailyStreak.current}` : ''}`
                        : `${dailyMutator.emoji} ${dailyMutator.name}${dailyStreak.current > 0 ? ` · 🔥${dailyStreak.current}` : ''}`
                    }
                    tooltip={`${dailyMutator.name}: ${dailyMutator.description}`}
                    portrait="gengworm"
                    onClick={launch(startDailyChallenge)}
                  />
                  <ModeCard
                    className="lobby-custom"
                    icon={<Sliders className="w-4 h-4" aria-hidden="true" />}
                    title={tr('menu.customShort', language)}
                    subtitle={tr('menu.customSub', language)}
                    tooltip={tr('menu.customMatch', language)}
                    portrait="venuworm"
                    onIntent={() => void MatchSetup.preload()}
                    onClick={click(() => setScreen('setup'))}
                  />
                </div>

                {/* Secondary navigation */}
                <div className="lobby-nav grid grid-cols-5 gap-1.5">
                  <NavButton
                    icon={<GraduationCap className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />}
                    label={tr('menu.tutorial', language)}
                    badge={!tutorialDone ? '1 min · 🎁' : undefined}
                    highlight={newcomer}
                    onClick={launch(startTutorial)}
                    title={
                      tutorialDone
                        ? 'Tutorial jugable de 1 minuto'
                        : 'Tutorial jugable de 1 minuto · Al terminarlo: 1 Ticket de Captura para elegir un Poké-Worm'
                    }
                  />
                  <NavButton
                    icon={<Crosshair className="text-cyan-300" aria-hidden="true" />}
                    label={language === 'en' ? 'Practice' : 'Práctica'}
                    title={language === 'en' ? 'Hit three targets with unlimited ammo' : 'Acierta a tres blancos con munición infinita'}
                    badge={practiceBest ? `${practiceBest}/3 ★` : undefined}
                    onClick={launch(startPractice)}
                  />
                  <NavButton
                    icon={<BookOpen className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />}
                    label="Pokédex"
                    onIntent={() => void TypeChartModal.preload()}
                    onClick={click(() => setTypeChartOpen(true))}
                    title={tr('menu.pokedex', language)}
                  />
                  <AccountNavButton
                    language={language}
                    onIntent={() => void ProfileModal.preload()}
                    onOpen={click(() => {
                      void ProfileModal.preload();
                      setProfileOpen(true);
                    })}
                  />
                  <NavButton
                    icon={<Settings className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />}
                    label={tr('menu.settings', language)}
                    onIntent={() => void PauseModal.preload()}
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
                  onIntent={() => void MatchSetup.preload()}
                  onClick={click(openLocalMultiplayerSetup)}
                />
                <MultiplayerOption
                  icon={<Globe className="w-5 h-5" aria-hidden="true" />}
                  title={tr('menu.mpOnlineTitle', language)}
                  subtitle={tr('menu.mpOnlineSub', language)}
                  className="from-sky-300 to-indigo-500"
                  onIntent={preloadOnlineDestination}
                  onClick={click(() => setScreen('online'))}
                />
                <JoinByCodeOption language={language} />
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

const ModeCard = memo(function ModeCard({
  icon,
  title,
  subtitle,
  tooltip,
  portrait,
  className = '',
  onIntent,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  tooltip?: string;
  portrait: string;
  className?: string;
  onIntent?: () => void;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={tooltip}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      onMouseEnter={() => soundEngine.playUiHover()}
      onClick={onClick}
      className={`lobby-mode rounded-xl font-black min-w-0 ${className} ${TACTILE}`}
    >
      {icon}
      <span className="min-w-0">
        <strong className="block leading-tight">{title}</strong>
        <span className="block leading-tight font-extrabold">{subtitle}</span>
      </span>
      <img alt="" src={`${import.meta.env.BASE_URL}sprites/worms/${portrait}.webp`} />
    </button>
  );
});

const NavButton = memo(function NavButton({
  icon,
  label,
  sub,
  badge,
  title,
  highlight = false,
  onIntent,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  sub?: string;
  badge?: string;
  title?: string;
  /** Soft glow for the newcomer's tutorial (an invitation, never a prompt). */
  highlight?: boolean;
  onIntent?: () => void;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onPointerEnter={onIntent}
      onFocus={onIntent}
      onClick={onClick}
      title={title}
      className={`relative flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg bg-slate-950/85 hover:bg-slate-800/95 border text-white font-extrabold text-[0.6875rem] cursor-pointer transition-colors min-w-0 ${
        highlight
          ? 'border-emerald-300/80 shadow-[0_0_0_2px_rgba(52,211,153,0.35),0_0_16px_rgba(52,211,153,0.45)] motion-safe:animate-pulse'
          : 'border-white/10 hover:border-white/25'
      }`}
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
});

const MultiplayerOption = memo(function MultiplayerOption({
  icon,
  title,
  subtitle,
  className,
  autoFocus,
  onIntent,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  className: string;
  autoFocus?: boolean;
  onIntent?: () => void;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      autoFocus={autoFocus}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      onMouseEnter={() => soundEngine.playUiHover()}
      onClick={onClick}
      className={`lobby-multiplayer w-full flex items-center gap-3 p-2.5 rounded-xl bg-gradient-to-b text-slate-950 text-left ${TACTILE} ${EDGE} ${className}`}
    >
      <span className="w-9 h-9 rounded-lg bg-slate-950/15 flex items-center justify-center shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block font-black text-[0.9375rem] leading-tight">{title}</span>
        <span className="block text-[0.6875rem] font-bold text-slate-950/75 leading-snug">{subtitle}</span>
      </span>
    </button>
  );
});

const MISSIONS_OPEN_KEY = 'pokeworms_menu_missions_open_v1';

/** Below this height the open panel pushes the menu off screen (typical laptop at 1440x900). */
const MISSIONS_FIT_HEIGHT = 1000;

/** The player's choice wins. Without one, open it (it is the daily hook) only if the whole menu still fits. */
function loadMissionsOpen(): boolean {
  try {
    const saved = globalThis.localStorage?.getItem(MISSIONS_OPEN_KEY);
    if (saved) return saved !== '0';
    return (globalThis.innerHeight ?? MISSIONS_FIT_HEIGHT) >= MISSIONS_FIT_HEIGHT;
  } catch {
    return true;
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

/** Self-contained toggle state so expanding/collapsing missions never re-renders the entire MainMenu. */
const MissionsPassSection = memo(function MissionsPassSection({
  missions,
  missionProgress,
  onClaim,
  language,
  todayKey,
  dailyMutator,
  dailyStreak,
  dailyRecord,
  onPlayDaily,
}: {
  missions: ReturnType<typeof buildDailyMissions>;
  missionProgress: ReturnType<typeof loadMissionProgress>;
  onClaim: (id: string) => void;
  language: Parameters<typeof tr>[1];
  todayKey: string;
  dailyMutator: ReturnType<typeof getDailyMutator>;
  dailyStreak: ReturnType<typeof getActiveDailyStreak>;
  dailyRecord: ReturnType<typeof getTodayDailyRecord>;
  onPlayDaily: () => void;
}) {
  const [open, setOpen] = useState(loadMissionsOpen);
  const toggle = useCallback(() => {
    setOpen((prev) => {
      const next = !prev;
      try {
        globalThis.localStorage?.setItem(MISSIONS_OPEN_KEY, next ? '1' : '0');
      } catch {
        // Private mode / quota: the toggle still works for this visit
      }
      return next;
    });
  }, []);

  return (
    <MissionsPass
      missions={missions}
      missionProgress={missionProgress}
      open={open}
      onToggle={toggle}
      onClaim={onClaim}
      language={language}
      daily={
        <DailyBoard
          todayKey={todayKey}
          mutator={dailyMutator}
          streak={dailyStreak}
          record={dailyRecord}
          onPlay={onPlayDaily}
        />
      }
    />
  );
});

const MissionsPass = memo(function MissionsPass({
  missions,
  missionProgress,
  open,
  onToggle,
  onClaim,
  language,
  daily,
}: {
  missions: ReturnType<typeof buildDailyMissions>;
  missionProgress: ReturnType<typeof loadMissionProgress>;
  open: boolean;
  onToggle: () => void;
  onClaim: (id: string) => void;
  language: Parameters<typeof tr>[1];
  /** Daily Challenge strip (mutator, streak, leaderboard) shown on top of the missions. */
  daily?: ReactNode;
}) {
  const doneCount = missions.filter((m) => missionProgress[m.id]?.completed).length;
  const claimable = missions.filter(
    (m) => missionProgress[m.id]?.completed && !missionProgress[m.id]?.claimed,
  ).length;

  return (
    <div className="missions w-full bg-slate-950/85 rounded-xl border border-white/10 text-left overflow-hidden">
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
      {open && daily}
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
                  <div className="text-[0.5625rem] text-slate-400 leading-snug">
                    {m.description}
                    {m.cadence === 'weekly' && <span className="text-sky-300"> · semanal</span>}
                  </div>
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
});
