import { memo, RefObject, Suspense, useEffect, useRef } from 'react';
import { WeaponId } from '../../data/weapons';
import { canSwitchWeapon } from '../../engine/TurnMachine';
import { InputState } from '../../engine/types';
import { soundEngine } from '../../audio/SoundEngine';
import { useGameStore } from '../../store/useGameStore';
import { useOnlineStore } from '../../store/useOnlineStore';
import { GameHUD } from '../GameHUD';
import { OnlineMatchOverlay, WeaponArsenal } from './lazyMatchPanels';

/**
 * Isolated HUD subscriber so high-frequency HUD emissions NEVER re-render MatchView or the canvas tree!
 */
export const MatchHudLayer = memo(function MatchHudLayer({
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
        ? onlinePlayerId && hud.activeWormOwnerPlayerId === onlinePlayerId && !hud.activeWormBotControlled
        : hud.activeTeamController === 'human' && !hud.activeWormBotControlled),
  );

  // Auto-close Arsenal when local player loses turn control
  useEffect(() => {
    if (arsenalOpen && (!isLocalPlayersTurn || !hud?.phase || !canSwitchWeapon(hud.phase))) {
      setArsenalOpen(false);
    }
  }, [isLocalPlayersTurn, arsenalOpen, setArsenalOpen, hud?.phase]);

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
      // Chrome refuses (and logs an error for) vibration before the first tap on the page
      const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
      if (window.matchMedia?.('(pointer: coarse)').matches && activation?.hasBeenActive !== false) {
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
        unlockAllTurn1={unlockAllTurn1}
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
