import { memo, useEffect, useRef } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronsUp, Crosshair } from 'lucide-react';
import type { InputState } from '../../engine/types';
import { useGameStore } from '../../store/useGameStore';

type Direction = 'left' | 'right' | 'up' | 'down';
type Pointers = Partial<Record<Direction | 'fire', number>>;

/** Release once even when pointerup is followed by lostpointercapture. */
function useHoldHandlers(onTouchInput: (patch: Partial<InputState>) => void) {
  const pointers = useRef<Pointers>({});
  useEffect(() => {
    // MatchView cancels simulation input here. Forget any stale pointer IDs
    // even if the browser never delivers their corresponding pointerup.
    const clear = () => { pointers.current = {}; };
    const onVisibilityChange = () => { if (document.hidden) clear(); };
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const unsubscribe = useGameStore.subscribe((state, prev) => {
      if ((state.pauseOpen && !prev.pauseOpen) || (state.typeChartOpen && !prev.typeChartOpen) ||
        (state.photoMode && !prev.photoMode)) clear();
    });
    return () => {
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubscribe();
    };
  }, []);

  return (key: Direction | 'fire') => {
    const finish = (e: React.PointerEvent<HTMLButtonElement>, cancel: boolean) => {
      if (pointers.current[key] !== e.pointerId) return;
      delete pointers.current[key];
      if (key !== 'fire') onTouchInput({ [key]: false });
      else onTouchInput(cancel ? { cancelCharge: true } : { fireHeld: false, fireJustReleased: true });
    };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0 || pointers.current[key] !== undefined) return;
        pointers.current[key] = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // On unsupported devices, pointerleave cancels the gesture.
        }
        onTouchInput(key === 'fire' ? { fireJustPressed: true, fireHeld: true } : { [key]: true });
      },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => finish(e, false),
      onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => finish(e, true),
      onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => finish(e, true),
      onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) finish(e, true);
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };
}

/** Max gap between two taps for a back-flip (matches the engine's upgrade window). */
const DOUBLE_TAP_MS = 260;

/**
 * One Jump button for touch: tap = jump forward, double tap = back-flip (high jump backwards).
 * The forward jump takes off on the first tap; a quick second tap upgrades it into the back-flip.
 */
function TouchJumpButton({ onTouchInput }: { onTouchInput: (patch: Partial<InputState>) => void }) {
  const lastTapRef = useRef(-Infinity);
  return (
    <button
      type="button"
      aria-label="Saltar (doble toque: salto mortal hacia atrás)"
      onPointerDown={(e) => {
        e.preventDefault();
        const now = performance.now();
        if (now - lastTapRef.current <= DOUBLE_TAP_MS) {
          lastTapRef.current = -Infinity;
          onTouchInput({ jumpBack: true });
          return;
        }
        lastTapRef.current = now;
        onTouchInput({ jumpForward: true });
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="game-btn w-[4rem] h-[4rem] short:w-[3.5rem] short:h-[3.5rem] flex flex-col items-center justify-center rounded-full bg-sky-600 active:bg-sky-400 active:scale-95 text-white font-black text-xs comic-border-sm transition-transform"
    >
      <ChevronsUp className="w-6 h-6" aria-hidden="true" />
      Saltar
      <span className="text-[0.5rem] font-bold text-sky-100/80 leading-none">×2 mortal</span>
    </button>
  );
}

interface TouchControlsProps {
  girder: boolean;
  charging: boolean;
  chargeable: boolean;
  retreat: boolean;
  /** Quick turn flow: during the retreat a button ends the turn (same as firing again). */
  canEndRetreat?: boolean;
  onRotateGirder?: (deltaRad: number) => void;
  onTouchInput: (patch: Partial<InputState>) => void;
}

// Anchor each thumb independently so enlarged controls stay inside the safe area.
// The gap between buttons must remain available for aiming and camera gestures.
export const TouchControls = memo(function TouchControls({ girder, charging, chargeable, retreat, canEndRetreat, onRotateGirder, onTouchInput }: TouchControlsProps) {
  const touchScale = useGameStore((s) => s.touchScale);
  const touchOpacity = useGameStore((s) => s.touchOpacity);
  const touchOffsetY = useGameStore((s) => s.touchOffsetY);
  const toggle = useGameStore(s => s.chargeMode === 'toggle') && chargeable;
  const english = useGameStore(s => s.language === 'en');
  const label = toggle && !charging ? (english ? 'CHARGE' : 'CARGAR') : (english ? 'FIRE' : 'FUEGO');
  const holdHandlers = useHoldHandlers(onTouchInput);

  return (
    <div
      className="pointer-events-none [&_button]:pointer-events-auto flex items-end justify-between gap-2 px-1 short:px-0"
      style={{
        transform: `translateY(-${touchOffsetY}px)`,
        opacity: touchOpacity,
      }}
    >
      {/* Movement + aim: inverted-T pad (like keyboard arrows). Amber = walk, sky = aim */}
      <div className="grid grid-cols-3 grid-rows-2 gap-1.5 short:gap-1" style={{ transform: `scale(${touchScale})`, transformOrigin: 'bottom left' }} role="group" aria-label="Mover y apuntar">
        <button
          type="button"
          aria-label="Subir mira"
          {...holdHandlers('up')}
          className="game-btn col-start-2 row-start-1 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex flex-col items-center justify-center rounded-xl bg-slate-950/92 active:bg-sky-400 active:text-slate-950 text-sky-300 comic-border-sm"
        >
          <ArrowUp className="w-6 h-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Mover izquierda"
          {...holdHandlers('left')}
          className="game-btn col-start-1 row-start-2 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-amber-400 active:text-slate-950 text-amber-300 comic-border-sm"
        >
          <ArrowLeft className="w-6 h-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Bajar mira"
          {...holdHandlers('down')}
          className="game-btn col-start-2 row-start-2 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-sky-400 active:text-slate-950 text-sky-300 comic-border-sm"
        >
          <ArrowDown className="w-6 h-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Mover derecha"
          {...holdHandlers('right')}
          className="game-btn col-start-3 row-start-2 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-amber-400 active:text-slate-950 text-amber-300 comic-border-sm"
        >
          <ArrowRight className="w-6 h-6" aria-hidden="true" />
        </button>
        <span className="col-start-1 row-start-1 self-end justify-self-center rounded-md bg-slate-950/80 px-1 py-px text-center text-[0.5625rem] font-black uppercase leading-tight text-amber-200 pointer-events-none">
          Mover
        </span>
        {/* Beside the up arrow, not above the right one: that arrow walks */}
        <span className="col-start-3 row-start-1 self-center justify-self-start rounded-md bg-slate-950/80 px-1 py-px text-center text-[0.5625rem] font-black uppercase leading-tight text-sky-200 pointer-events-none">
          Apuntar
        </span>
      </div>

      {/* Actions: girder rotation (only with Rock Girder) + single Jump button + big FIRE */}
      <div style={{ transform: `scale(${touchScale})`, transformOrigin: 'bottom right' }} className="hud-touch-actions flex items-end gap-1.5 sm:gap-2 short:gap-1.5">
        {!retreat && girder && onRotateGirder && (
          <div className="flex flex-col gap-1.5 short:gap-1">
            <button
              type="button"
              onClick={() => onRotateGirder(-Math.PI / 12)}
              aria-label="Rotar viga a la izquierda"
              className="game-btn min-h-[2.75rem] short:min-h-[2.5rem] px-3 rounded-xl bg-slate-800 active:bg-amber-400 active:text-slate-950 text-white font-black text-xs comic-border-sm"
            >
              ⟲ Viga
            </button>
            <button
              type="button"
              onClick={() => onRotateGirder(Math.PI / 12)}
              aria-label="Rotar viga a la derecha"
              className="game-btn min-h-[2.75rem] short:min-h-[2.5rem] px-3 rounded-xl bg-slate-800 active:bg-amber-400 active:text-slate-950 text-white font-black text-xs comic-border-sm"
            >
              Viga ⟳
            </button>
          </div>
        )}
        <TouchJumpButton onTouchInput={onTouchInput} />
        {retreat && canEndRetreat && (
          <button
            type="button"
            onClick={() => onTouchInput({ fireJustPressed: true })}
            aria-label={english ? 'End turn' : 'Terminar turno'}
            className="game-btn w-[4.25rem] h-[4.25rem] short:w-[3.875rem] short:h-[3.875rem] flex flex-col items-center justify-center rounded-full bg-amber-400 active:bg-amber-300 active:scale-95 text-slate-950 font-black text-[0.6875rem] leading-tight comic-border transition-transform"
          >
            <span aria-hidden="true" className="text-lg leading-none">⏭</span>
            {english ? 'END' : 'FIN'}
          </button>
        )}
        {!retreat && <button
          type="button"
          data-charging={charging || undefined}
          aria-label={!chargeable || toggle ? label : english ? 'Fire: hold to charge, release to fire' : 'Fuego: mantén para cargar y suelta para disparar'}
          {...holdHandlers('fire')}
          className="game-btn w-[5.25rem] h-[5.25rem] short:w-[4.75rem] short:h-[4.75rem] flex flex-col items-center justify-center rounded-full bg-rose-600 active:bg-rose-400 active:scale-95 text-white font-black text-base comic-border shadow-[0_0_18px_rgba(244,63,94,0.55)] transition-transform"
        >
          <Crosshair className="w-6 h-6" aria-hidden="true" />
          {label}
        </button>}
      </div>
    </div>
  );
});
