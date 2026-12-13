import { Suspense, useCallback, useEffect, useState } from 'react';
import { getOnlineClient } from './net/onlineRuntime';
import { startCloudSync } from './net/cloudSync';
import { startProgressEpochCheck } from './net/progressEpochSync';
import { startStoryGuardianSync } from './store/storyGuardianSync';
import { getBattleTrackForBiome, musicSequencer } from './audio/MusicSequencer';
import { soundEngine } from './audio/SoundEngine';
import { useGameStore } from './store/useGameStore';
import { normalizeJoinCode } from './store/online/matchmakingActions';
import { useOnlineStore } from './store/useOnlineStore';
import { MainMenu } from './ui/MainMenu';
import { RotateDeviceOverlay } from './ui/RotateDeviceOverlay';
import { ToastContainer } from './ui/ToastContainer';
import { GamemasterOverlay } from './ui/GamemasterOverlay';
import { PauseModal } from './ui/match/lazyMatchPanels';
import { lazyWithPreload } from './ui/lazyWithPreload';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { installUiClickFeedback } from './ui/uiClickFeedback';
import { MatchView } from './ui/match/MatchView';

const AchievementsModal = lazyWithPreload(() =>
  import('./ui/AchievementsModal').then((m) => ({ default: m.AchievementsModal })),
);

const MatchSetup = lazyWithPreload(() =>
  import('./ui/MatchSetup').then((m) => ({ default: m.MatchSetup })),
);
const OnlineHub = lazyWithPreload(() =>
  import('./ui/OnlineHub').then((m) => ({ default: m.OnlineHub })),
);
const VictoryScreen = lazyWithPreload(() =>
  import('./ui/VictoryScreen').then((m) => ({ default: m.VictoryScreen })),
);
const StoryScreen = lazyWithPreload(() =>
  import('./ui/story/StoryScreen').then((m) => ({ default: m.StoryScreen })),
);
const TypeChartModal = lazyWithPreload(() =>
  import('./ui/TypeChartModal').then((m) => ({ default: m.TypeChartModal })),
);

export default function App() {
  const [resultsCaption, setResultsCaption] = useState<HTMLDivElement | null>(null);
  const quality = useGameStore((s) => s.particleQuality);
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
  // Story guardians unlock their Poké-Worm everywhere; signed-in trainers keep their saves in the cloud
  useEffect(() => {
    startProgressEpochCheck();
    startStoryGuardianSync();
    startCloudSync();
  }, []);

  useEffect(() => {
    if (typeChartOpen && screen !== 'playing') {
      musicSequencer.setTrack('pokedex_theme');
    } else if (screen === 'playing') {
      musicSequencer.setTrack(getBattleTrackForBiome(activeMatchConfig?.biome));
    } else if (screen === 'victory') {
      musicSequencer.setTrack('victory_screen');
    } else if (screen === 'menu' || screen === 'setup' || screen === 'online' || screen === 'story') {
      musicSequencer.setTrack('main_menu');
    }
  }, [screen, activeMatchConfig?.biome, typeChartOpen]);

  // Instant click sound on every button of the game (menus, HUD, panels)
  useEffect(() => installUiClickFeedback(), []);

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
      const roomCode = normalizeJoinCode(params.get('sala') ?? '');
      const partyCode = normalizeJoinCode(params.get('grupo') ?? '');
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
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('sala');
      cleanUrl.searchParams.delete('grupo');
      window.history.replaceState({}, '', cleanUrl);
    } catch {
      // ignore invalid URL environments
    }
  }, [pendingInviteLink]);

  // Warm common menu destinations. Leave networking and match-only panels on demand.
  useEffect(() => {
    const preload = () => {
      // Menu buttons open these: warm them all so the first tap renders without suspending
      void TypeChartModal.preload();
      void AchievementsModal.preload();
      void MatchSetup.preload();
      void StoryScreen.preload();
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
      <main data-quality={quality} className="w-full h-full overflow-hidden bg-slate-950 text-slate-100">
        {screen === 'menu' && <MainMenu />}
        <Suspense
          fallback={
            <div className="screen-loading w-full h-full flex items-center justify-center bg-slate-950 text-amber-300 font-black">
              Cargando PokéWorms...
            </div>
          }
        >
          {screen === 'setup' && <MatchSetup />}
          {screen === 'online' && <OnlineHub />}
          {screen === 'story' && <StoryScreen />}
          {screen === 'playing' && <MatchView />}
          {screen === 'victory' && lastSummary && (
            <VictoryScreen summary={lastSummary} captionRef={setResultsCaption} />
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
        <GamemasterOverlay resultsCaption={resultsCaption} />
        <RotateDeviceOverlay />
      </main>
    </ErrorBoundary>
  );
}
