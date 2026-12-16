import { Suspense, useCallback, useEffect, useState } from 'react';
import { getOnlineClient } from './net/onlineRuntime';
import { loadSavedAuthToken, loadSavedGuest } from './net/client/clientCore';
import { formatRoomCode } from './ui/online/hub/hubFormat';
import { roomModeLabel } from './net/teams/roomModes';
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
import {
  AchievementsModal,
  MatchSetup,
  OnlineHub,
  PauseModal,
  StoryScreen,
  TypeChartModal,
  VictoryScreen,
  preloadMenuDestinations,
} from './ui/lazyMenuScreens';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { installUiClickFeedback } from './ui/uiClickFeedback';
import { MatchView } from './ui/match/MatchView';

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

  // A reload (or a phone reopening a killed tab) mid online match lands on the menu: if this tab
  // still has an online session, ask the server whether a match is waiting for us and offer it.
  const activeMatchReconnect = useOnlineStore((s) => s.activeMatchReconnect);
  const [rejoinDismissed, setRejoinDismissed] = useState(false);
  // Asked again every time the menu shows (not only at start-up): a match the CPU finished while
  // the player was elsewhere must not be offered: drop the old answer, then ask the server.
  useEffect(() => {
    if (screen !== 'menu' || (!loadSavedGuest() && !loadSavedAuthToken())) return;
    if (!useOnlineStore.getState().inOnlineMatch) useOnlineStore.setState({ activeMatchReconnect: null });
    const tid = window.setTimeout(() => {
      void (async () => {
        await getOnlineClient();
        await useOnlineStore.getState().checkActiveMatch();
      })();
    }, 500);
    return () => window.clearTimeout(tid);
  }, [screen]);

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

  // Warm all menu destinations once the first paint settles so the first tap renders synchronously
  useEffect(() => {
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preloadMenuDestinations, { timeout: 1200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const tid = window.setTimeout(preloadMenuDestinations, 400);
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

        {screen === 'menu' && activeMatchReconnect && !rejoinDismissed && !pendingInviteLink && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
            <div
              role="dialog"
              aria-labelledby="rejoin-title"
              className="max-w-sm w-full bg-slate-900 rounded-2xl comic-border p-5 space-y-4 text-center"
            >
              <h2 id="rejoin-title" className="text-lg font-black text-amber-300">
                Partida online en curso
              </h2>
              <p className="text-sm text-slate-200">
                Tienes una partida {roomModeLabel(activeMatchReconnect.mode)} en marcha (sala{' '}
                <span className="font-mono font-black text-sky-300">{formatRoomCode(activeMatchReconnect.roomCode)}</span>).{' '}
                {activeMatchReconnect.aiCovering
                  ? 'La CPU está jugando por ti hasta que vuelvas.'
                  : 'Tu asiento sigue reservado.'}
              </p>
              <div className="flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setRejoinDismissed(true)}
                  className="min-h-11 px-4 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs cursor-pointer"
                >
                  Ahora no
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRejoinDismissed(true);
                    useGameStore.getState().setScreen('online');
                    void useOnlineStore.getState().reconnectToActiveMatch();
                  }}
                  className="min-h-11 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer"
                >
                  Volver a la partida
                </button>
              </div>
            </div>
          </div>
        )}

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
                <span className="font-mono font-black text-sky-300">{formatRoomCode(pendingInviteLink.code)}</span>?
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
