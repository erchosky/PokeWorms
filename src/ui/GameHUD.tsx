import { memo, RefObject, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Backpack,
  BookOpen,
  Crosshair,
  Flame,
  Maximize2,
  Megaphone,
  Minimize2,
  Pause,
  RotateCcw,
  Wind,
} from 'lucide-react';
import { getHeldItemById } from '../data/heldItems';
import { ROLE_META } from '../data/pokemonSkins';
import { TYPE_META } from '../data/typeChart';
import { getWeaponById } from '../data/weapons';
import { getWeatherById } from '../data/weather';
import { HudSnapshot, InputState, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { HeldItemSpriteIcon, WeaponSpriteIcon } from './AssetIcons';
import { WormPreviewCanvas } from './WormPreviewCanvas';
import {
  getFullscreenElement,
  isFullscreenSupported,
  onFullscreenChange,
  toggleFullscreen,
} from './fullscreen';

/** Hold-style touch button handlers: press -> true, release/cancel/leave -> false. */
function holdHandlers(
  onTouchInput: (patch: Partial<InputState>) => void,
  key: 'left' | 'right' | 'up' | 'down',
) {
  const release = () => onTouchInput({ [key]: false });
  return {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      // Keep receiving events even if the thumb slides a bit off the button
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore (old browsers)
      }
      onTouchInput({ [key]: true });
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

interface GameHUDProps {
  hud: HudSnapshot;
  minimapRef: RefObject<HTMLCanvasElement | null>;
  fpsRef: RefObject<HTMLSpanElement | null>;
  canControlOverride?: boolean;
  onMinimapClick: (worldX: number, worldY: number) => void;
  onCenterCamera: () => void;
  onSetFuse: (sec: number) => void;
  onToggleAirstrikeDir: () => void;
  onTouchInput: (patch: Partial<InputState>) => void;
  onResetInputs: () => void;
}

export const GameHUD = memo(function GameHUD({
  hud,
  minimapRef,
  fpsRef,
  canControlOverride,
  onMinimapClick,
  onCenterCamera,
  onSetFuse,
  onToggleAirstrikeDir,
  onTouchInput,
  onResetInputs,
}: GameHUDProps) {
  const setArsenalOpen = useGameStore((s) => s.setArsenalOpen);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setPauseOpen = useGameStore((s) => s.setPauseOpen);
  const showFps = useGameStore((s) => s.showFps);

  // Show touch controls on touch/coarse-pointer devices or narrow screens (via matchMedia listener, zero resize spam!)
  const [showTouchControls, setShowTouchControls] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mqCoarse = window.matchMedia('(pointer: coarse)');
    const mqNarrow = window.matchMedia('(max-width: 1023px)');
    // Touch-only devices (phones, tablets, Windows tablet mode): primary pointer coarse, or touch
    // available with no mouse/trackpad at all. Touchscreen laptops used with a mouse keep the
    // clean PC HUD (keyboard + mouse), unless the window is narrow.
    const mqTouchOnly = window.matchMedia('(any-pointer: coarse) and (not (any-pointer: fine))');
    const update = () => {
      const next = mqCoarse.matches || mqNarrow.matches || mqTouchOnly.matches;
      setShowTouchControls((prev) => (prev === next ? prev : next));
    };
    update();
    const listen = (mq: MediaQueryList) => {
      if (mq.addEventListener) mq.addEventListener('change', update);
      else mq.addListener(update);
    };
    const unlisten = (mq: MediaQueryList) => {
      if (mq.removeEventListener) mq.removeEventListener('change', update);
      else mq.removeListener(update);
    };
    listen(mqCoarse);
    listen(mqNarrow);
    listen(mqTouchOnly);
    return () => {
      unlisten(mqCoarse);
      unlisten(mqNarrow);
      unlisten(mqTouchOnly);
    };
  }, []);

  const isHumanTurn =
    canControlOverride !== undefined
      ? canControlOverride
      : hud.activeTeamController === 'human' && !hud.activeWormBotControlled;
  const canControl =
    isHumanTurn &&
    (hud.phase === 'PLAYER_CONTROL' ||
      hud.phase === 'CHARGING' ||
      hud.phase === 'RETREAT');

  // Fullscreen toggle (hidden where unsupported, e.g. iPhone Safari or installed PWA)
  const [fullscreenSupported] = useState(() => isFullscreenSupported());
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(getFullscreenElement()) : false,
  );
  useEffect(() => {
    if (!fullscreenSupported) return;
    return onFullscreenChange(() => setIsFullscreen(Boolean(getFullscreenElement())));
  }, [fullscreenSupported]);

  // Critical fix: reset held touch inputs immediately when human turn/control ends so worm never walks stuck!
  useEffect(() => {
    if (!canControl) {
      onResetInputs();
    }
  }, [canControl, hud.activeWormId, onResetInputs]);

  const activeType = TYPE_META[hud.activeWormType];
  const activeRole = ROLE_META[hud.activeWormRole ?? 'hybrid'];
  const activeItem = getHeldItemById(hud.activeWormHeldItem);
  const weatherDef = getWeatherById(hud.weather);
  const nextWeatherDef = getWeatherById(hud.nextWeather);
  const weapon = getWeaponById(hud.selectedWeapon);
  const weaponType = TYPE_META[weapon.type];
  const ammoCount = hud.activeTeamAmmo[weapon.id] ?? 0;
  const secondsDisplay = Math.ceil(hud.turnTimer);
  const timerUrgent =
    (hud.phase === 'PLAYER_CONTROL' || hud.phase === 'CHARGING') &&
    secondsDisplay <= 5;

  const windAbs = Math.abs(hud.wind);
  const windPct = Math.min(100, windAbs);
  // Faster animated stripes for stronger wind (classic Worms Armageddon wind meter!)
  const windAnimSec = windAbs > 0 ? Math.max(0.22, 1.3 - (windAbs / 100) * 1.05) : 0;

  const handleMinimapPointer = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    onMinimapClick(nx * WORLD_WIDTH, ny * WORLD_HEIGHT);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between gap-1 safe-hud">
      {/* TOP BAR — Classic Worms Event Ticker + Compact Arcade Utility Buttons */}
      <div className="flex items-start justify-between gap-2">
        {/* Left: Compact Action Icons */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPauseOpen(true)}
            aria-label="Abrir pausa y ajustes"
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-lg bg-slate-950/92 hover:bg-slate-800 text-slate-100 text-xs font-black comic-border-sm cursor-pointer"
            title="Pausa (Esc)"
          >
            <Pause className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span className="hidden sm:inline short:hidden">Pausa</span>
          </button>
          <button
            type="button"
            onClick={() => setTypeChartOpen(true)}
            aria-label="Abrir Pokédex y tabla de tipos"
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-lg bg-slate-950/92 hover:bg-slate-800 text-slate-100 text-xs font-black comic-border-sm cursor-pointer"
            title="Pokédex y Tabla de Tipos"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden sm:inline short:hidden">Tipos</span>
          </button>
          <button
            type="button"
            onClick={onCenterCamera}
            aria-label="Centrar cámara en el gusano activo"
            className="inline-flex items-center justify-center p-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-lg bg-slate-950/92 hover:bg-slate-800 text-emerald-400 comic-border-sm cursor-pointer"
            title="Centrar cámara (C)"
          >
            <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          {fullscreenSupported && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              aria-pressed={isFullscreen}
              className="inline-flex items-center justify-center p-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-lg bg-slate-950/92 hover:bg-slate-800 text-violet-300 comic-border-sm cursor-pointer"
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Center: Classic Worms Armageddon Arcade Event Ticker! */}
        <div className="flex-1 max-w-xl flex flex-col items-center gap-1 min-w-0">
          <div className="w-full flex items-center justify-center gap-2 px-3 py-1.5 short:py-1 rounded-lg bg-slate-950/94 comic-border-sm overflow-hidden">
            <Megaphone className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <p className="text-xs sm:text-sm font-black text-amber-100 truncate tracking-wide">
              {hud.tickerText}
            </p>
          </div>

          <div className="pointer-events-auto max-w-full flex flex-nowrap items-center justify-start gap-1.5 overflow-x-auto no-scrollbar *:shrink-0 *:whitespace-nowrap sm:flex-wrap sm:justify-center short:flex-nowrap short:justify-start">
            <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-[0.625rem] font-black uppercase text-slate-200">
              R{hud.roundCount} · T{hud.turnCount}
            </span>
            <span
              className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-[0.625rem] font-black text-white truncate max-w-[14.375rem]"
              title={`${hud.activeWormPassiveName}: ${hud.activeWormPassiveDesc} · Peso: ${hud.activeWormWeight}`}
            >
              {hud.activeWormEvolved ? '⭐ ' : ''}
              {hud.activeWormName} ·{' '}
              <span style={{ color: activeType.color }}>{activeType.label}</span> ·{' '}
              <span style={{ color: activeRole.color }}>{activeRole.emoji}</span>
              {!isHumanTurn && ' (CPU)'}
            </span>
            <span
              className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-[0.625rem] font-black text-sky-200"
              title={`${weatherDef.name}: ${weatherDef.description} | Previsión: ${nextWeatherDef.name}`}
            >
              {weatherDef.emoji} {weatherDef.name} ({hud.weatherTurnsLeft}t) → {nextWeatherDef.emoji}
            </span>
            {activeItem.id !== 'none' && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950/90 border text-[0.625rem] font-black ${
                  hud.activeWormHeldItemUsed
                    ? 'border-slate-700 text-slate-500 line-through opacity-60'
                    : 'border-amber-500/60 text-amber-200'
                }`}
                title={activeItem.description}
              >
                <HeldItemSpriteIcon itemId={activeItem.id} size={14} className="w-3.5 h-3.5" />
                {activeItem.shortName}
              </span>
            )}
            <span
              className="px-2 py-0.5 rounded bg-slate-950/90 border border-sky-500/50 text-[0.625rem] font-black text-sky-300 tabular-nums"
              title="Estamina de movimiento restante en este turno"
            >
              🏃 {hud.activeWormStamina}/{hud.activeWormMaxStamina}
            </span>
            <span
              className={`px-2 py-0.5 rounded bg-slate-950/90 border text-[0.625rem] font-black tabular-nums ${
                hud.activeWormEvolved
                  ? 'border-amber-400 text-amber-300'
                  : 'border-purple-500/50 text-purple-200'
              }`}
              title="Barra de Evolución: se carga al hacer daño; al 100% evoluciona (+25 HP, +peso, +15% daño)"
            >
              ⭐ {hud.activeWormEvolved ? 'EVO' : `${hud.activeWormEvolutionCharge}%`}
            </span>
            {hud.activeWormGrudgeTargetName && (
              <span className="px-2 py-0.5 rounded bg-rose-950/90 border border-rose-500 text-[0.625rem] font-black text-rose-300">
                💢 vs {hud.activeWormGrudgeTargetName}
              </span>
            )}
            {hud.suddenDeathActive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 text-white text-[0.625rem] font-black border border-black">
                <Flame className="w-3 h-3" aria-hidden="true" /> MUERTE SÚBITA
              </span>
            )}
          </div>

          {/* Turn Order Strip with Pokémon Avatars */}
          {hud.turnQueue && hud.turnQueue.length > 1 && (
            <div
              className="pointer-events-auto hidden md:flex short:hidden max-w-full overflow-x-auto no-scrollbar *:shrink-0 items-center gap-1 px-2 py-1 rounded-xl bg-slate-950/88 border border-slate-700/80"
              aria-label="Orden de los próximos turnos"
            >
              {hud.turnQueue.slice(0, 6).map((entry, idx) => (
                <div
                  key={`${entry.wormId}-${idx}`}
                  title={`${entry.ownerName ? `${entry.ownerName} · ` : ''}${entry.name}${entry.botControlled ? ' (CPU)' : ''}`}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[0.625rem] font-black ${
                    entry.isCurrent
                      ? 'bg-amber-400/20 border-amber-400 text-white scale-105'
                      : 'bg-slate-900/80 border-slate-800 text-slate-300'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: entry.teamColor }}
                  />
                  <WormPreviewCanvas skinId={entry.skinId} size={22} animate={false} />
                  <span className="max-w-[3.625rem] truncate">
                    {entry.ownerName ?? entry.name}
                  </span>
                  {entry.botControlled ? (
                    <span aria-label="CPU">🤖</span>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Optional FPS badge */}
        <div className="shrink-0 flex items-center gap-1.5">
          {showFps && (
            <span
              ref={fpsRef}
              className="px-2 py-1 rounded bg-slate-950/92 text-emerald-400 font-mono font-bold text-xs comic-border-sm tabular-nums"
            >
              60 FPS
            </span>
          )}
        </div>
      </div>

      {/* CENTER PHASE / KILL-CAM BANNER */}
      <div className="flex flex-col items-center gap-1.5 pointer-events-none">
        {hud.killCamActive && (
          <div className="px-4 py-1 rounded-lg bg-rose-600 text-white font-black text-xs sm:text-sm uppercase tracking-widest comic-border-sm">
            ★ KILL-CAM · CÁMARA LENTA ★
          </div>
        )}
        {hud.bannerText && (
          <div className="max-w-[92vw] px-5 py-2 short:px-3 short:py-1 rounded-xl bg-slate-950/95 comic-border text-center">
            <p
              className="text-base sm:text-2xl short:text-lg font-black tracking-wide comic-outline-sm"
              style={{ color: hud.bannerColor }}
            >
              {hud.bannerText}
            </p>
          </div>
        )}
      </div>

      {/* BOTTOM BAR — Classic Worms Arcade Corners (Timer + Team HP left, Wind + Weapon + Minimap right) */}
      <div className="flex flex-col gap-2">
        {/* Complete Touch Controls (coarse pointer OR < 1024px, includes Backflip!) */}
        {showTouchControls && canControl && (
          <div className="pointer-events-auto flex items-end justify-between gap-2 px-1 short:px-0">
            {/* Movement + aim: 2x2 pad on narrow portrait phones, single row elsewhere */}
            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center sm:gap-2 short:flex short:gap-1.5">
              <button
                type="button"
                aria-label="Mover izquierda"
                {...holdHandlers(onTouchInput, 'left')}
                className="game-btn min-w-[3rem] min-h-[3rem] short:min-w-[2.75rem] short:min-h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-amber-400 active:text-slate-950 text-white comic-border-sm"
              >
                <ArrowLeft className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Mover derecha"
                {...holdHandlers(onTouchInput, 'right')}
                className="game-btn min-w-[3rem] min-h-[3rem] short:min-w-[2.75rem] short:min-h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-amber-400 active:text-slate-950 text-white comic-border-sm"
              >
                <ArrowRight className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Subir mira"
                {...holdHandlers(onTouchInput, 'up')}
                className="game-btn min-w-[3rem] min-h-[3rem] short:min-w-[2.75rem] short:min-h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-sky-400 active:text-slate-950 text-white comic-border-sm max-sm:order-first"
              >
                <ArrowUp className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Bajar mira"
                {...holdHandlers(onTouchInput, 'down')}
                className="game-btn min-w-[3rem] min-h-[3rem] short:min-w-[2.75rem] short:min-h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-sky-400 active:text-slate-950 text-white comic-border-sm max-sm:order-first"
              >
                <ArrowDown className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>

            {/* Actions: FIRE big on the right, jumps stacked on narrow screens */}
            <div className="grid grid-cols-[auto_auto] gap-1.5 sm:flex sm:items-center sm:gap-2 short:gap-1.5">
              <button
                type="button"
                onClick={() => onTouchInput({ jumpBack: true })}
                onContextMenu={(e) => e.preventDefault()}
                aria-label="Salto mortal hacia atrás"
                className="game-btn min-h-[3rem] short:min-h-[2.75rem] inline-flex items-center justify-center gap-1 px-3 rounded-xl bg-indigo-600 active:bg-indigo-400 text-white font-black text-xs comic-border-sm"
                title="Salto mortal atrás"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span className="tiny:hidden">Mortal</span>
              </button>
              <button
                type="button"
                onClick={() => onTouchInput({ jumpForward: true })}
                onContextMenu={(e) => e.preventDefault()}
                className="game-btn min-h-[3rem] short:min-h-[2.75rem] px-3.5 rounded-xl bg-sky-600 active:bg-sky-400 text-white font-black text-xs comic-border-sm"
              >
                Salto
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore (old browsers)
                  }
                  onTouchInput({ fireJustPressed: true, fireHeld: true });
                }}
                onPointerUp={() =>
                  onTouchInput({ fireHeld: false, fireJustReleased: true })
                }
                onPointerCancel={() =>
                  onTouchInput({ cancelCharge: true })
                }
                onContextMenu={(e) => e.preventDefault()}
                className="game-btn col-start-2 row-start-1 row-span-2 min-h-[3rem] min-w-[4.75rem] short:min-h-[2.75rem] sm:min-w-0 px-5 rounded-xl bg-rose-600 active:bg-rose-400 text-white font-black text-sm comic-border-sm"
              >
                FUEGO
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-1.5 sm:gap-2 short:flex-nowrap">
          {/* Bottom-Left: Chunky Worms Arcade Clock + Compact Stacked Team HP Bars */}
          <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2 min-w-0">
            {/* Chunky WA Turn Timer Box */}
            <div
              className={`shrink-0 min-w-[3.25rem] h-[3.125rem] sm:min-w-[3.625rem] sm:h-[3.375rem] short:min-w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl comic-border font-black text-2xl sm:text-3xl short:text-2xl tabular-nums ${
                timerUrgent
                  ? 'bg-rose-600 text-white'
                  : hud.phase === 'RETREAT'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-950/94 text-amber-300'
              }`}
            >
              {hud.phase === 'PLAYER_CONTROL' ||
              hud.phase === 'CHARGING' ||
              hud.phase === 'RETREAT'
                ? secondsDisplay
                : `R${hud.roundCount}`}
            </div>

            {/* Compact Stacked Team Bars */}
            <div className="bg-slate-950/92 px-2.5 py-2 short:py-1.5 rounded-xl comic-border min-w-[9.375rem] sm:min-w-[13.4375rem] short:min-w-[11.25rem] space-y-1 short:space-y-0.5">
              {hud.teams.map((t) => {
                const pct = Math.max(
                  0,
                  Math.min(100, (t.totalHp / Math.max(1, t.maxTotalHp)) * 100),
                );
                const isTurn = t.id === hud.activeTeamId;
                return (
                  <div key={t.id} className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[0.6875rem] font-black truncate w-[4rem] min-[400px]:w-[4.625rem] sm:w-[5.75rem]"
                        style={{ color: t.color }}
                      >
                        {isTurn ? '▶ ' : ''}
                        {t.name}
                      </span>
                      <div className="flex-1 h-3 rounded bg-slate-800 border border-black overflow-hidden">
                        <div
                          className="h-full transition-[width] duration-200"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: t.color,
                          }}
                        />
                      </div>
                      <span className="text-[0.625rem] font-black text-slate-200 tabular-nums w-7 text-right">
                        {t.totalHp}
                      </span>
                      {t.chessClockRemaining !== undefined && (
                        <span
                          className={`text-[0.625rem] font-mono font-black tabular-nums px-1 rounded ${
                            t.chessClockRemaining <= 20
                              ? 'bg-rose-600/80 text-white'
                              : 'bg-slate-800 text-amber-300'
                          }`}
                          title="Reloj de ajedrez del equipo"
                        >
                          {Math.floor(t.chessClockRemaining / 60)}:
                          {String(t.chessClockRemaining % 60).padStart(2, '0')}
                        </span>
                      )}
                    </div>
                    {t.legendaryCharge > 0 && (
                      <div className="flex items-center gap-1.5 pl-1">
                        <span className="text-[0.5625rem] font-black text-amber-300">🌟</span>
                        <div className="flex-1 h-1.5 rounded bg-slate-900 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-amber-400 to-fuchsia-400 transition-[width] duration-200"
                            style={{ width: `${Math.min(100, t.legendaryCharge)}%` }}
                          />
                        </div>
                        <span className="text-[0.5625rem] font-bold text-amber-200 tabular-nums w-6 text-right">
                          {t.legendaryCharge}%
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom-Right: Active Weapon + Classic Animated Wind Bar + Compact Minimap */}
          <div className="pointer-events-auto flex flex-col items-end gap-1.5 max-sm:w-full max-sm:flex-row max-sm:items-stretch short:flex-row short:items-end min-w-0">
            {/* Compact Weapon Pill + Right-Click Arsenal Button */}
            <div className="flex items-center gap-2 bg-slate-950/94 px-2.5 py-1.5 rounded-xl comic-border max-sm:flex-1 min-w-0">
              <div
                className="w-9 h-9 rounded-lg border-2 border-black/70 shrink-0 flex items-center justify-center p-0.5"
                style={{
                  background: `radial-gradient(circle at 50% 50%, ${weaponType.color}66 0%, rgba(15, 23, 42, 0.92) 86%)`,
                  color: weaponType.textColor,
                }}
              >
                <WeaponSpriteIcon
                  weaponId={weapon.id}
                  fallbackGlyph={weapon.iconGlyph}
                  size={32}
                  className="w-8 h-8"
                />
              </div>

              <div className="min-w-0 sm:min-w-[6rem] flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-black text-xs sm:text-sm text-white truncate">
                    {weapon.name}
                  </span>
                  <span className="shrink-0 text-xs font-black text-amber-300">
                    {ammoCount === Infinity ? '∞' : `×${ammoCount}`}
                  </span>
                </div>

                {weapon.configurableFuse ? (
                  <div className="flex items-center gap-1 mt-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={!isHumanTurn}
                        onClick={() => onSetFuse(s)}
                        className={`w-4 h-4 pointer-coarse:w-6 pointer-coarse:h-6 pointer-coarse:text-xs rounded text-[0.625rem] font-black disabled:opacity-40 cursor-pointer ${
                          hud.grenadeFuse === s
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                ) : weapon.id === 'thunder' ? (
                  <button
                    type="button"
                    disabled={!isHumanTurn}
                    onClick={onToggleAirstrikeDir}
                    className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 pointer-coarse:py-1 rounded bg-amber-400/20 hover:bg-amber-400/35 disabled:opacity-40 border border-amber-400 text-[0.625rem] font-black text-amber-200 cursor-pointer"
                  >
                    {hud.airstrikeDirection === 1 ? 'Derecha →' : '← Izquierda'}
                  </button>
                ) : (
                  <p className="text-[0.625rem] text-slate-300 font-bold leading-tight pointer-coarse:hidden">
                    Clic Der. / Tab: Armas
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setArsenalOpen(true)}
                disabled={!isHumanTurn}
                className="shrink-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 pointer-coarse:min-h-[2.5rem] pointer-coarse:px-3 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-black text-xs comic-border-sm cursor-pointer"
                title="Abrir Arsenal (Clic Derecho o Tab)"
              >
                <Backpack className="w-3.5 h-3.5" /> Armas
              </button>
            </div>

            <div className="flex items-end gap-2 max-sm:items-stretch">
              {/* Classic Animated Worms Wind Bar (Bottom-Right!) */}
              <div className="bg-slate-950/94 px-2.5 py-1.5 rounded-xl comic-border min-w-[6.5rem] min-[400px]:min-w-[8rem] sm:min-w-[10.5rem] short:min-w-[8.75rem] max-sm:h-full max-sm:flex max-sm:flex-col max-sm:justify-center">
                <div className="flex items-center justify-between text-[0.625rem] font-black text-slate-200 mb-1">
                  <span className="inline-flex items-center gap-1 text-sky-300 uppercase">
                    <Wind className="w-3 h-3" /> Viento
                  </span>
                  <span className="tabular-nums text-amber-300">
                    {hud.wind === 0 ? 'CALMA' : `${hud.wind < 0 ? '◄' : '►'} ${windAbs}`}
                  </span>
                </div>
                <div className="relative h-3.5 w-full rounded bg-slate-900 border-2 border-black overflow-hidden">
                  <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-white/80 z-10" />
                  {hud.wind < 0 ? (
                    <div
                      className="absolute top-0 bottom-0 right-1/2 wind-bar-left"
                      style={{
                        width: `${windPct * 0.5}%`,
                        animationDuration: `${windAnimSec}s`,
                      }}
                    />
                  ) : hud.wind > 0 ? (
                    <div
                      className="absolute top-0 bottom-0 left-1/2 wind-bar-right"
                      style={{
                        width: `${windPct * 0.5}%`,
                        animationDuration: `${windAnimSec}s`,
                      }}
                    />
                  ) : null}
                </div>
              </div>

              {/* Compact Interactive Minimap */}
              <div className="bg-slate-950/94 p-1 rounded-xl comic-border hidden sm:block short:hidden">
                <canvas
                  ref={minimapRef}
                  width={184}
                  height={84}
                  onClick={handleMinimapPointer}
                  className="w-[11.5rem] h-[5.25rem] rounded cursor-crosshair block"
                  title="Haz clic en el minimapa para mover la cámara"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
