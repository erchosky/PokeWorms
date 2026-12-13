import { canSwitchWeapon } from '../engine/TurnMachine';
import { formatKeyCode } from '../engine/InputManager';
import { memo, RefObject, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Backpack,
  BookOpen,
  Camera,
  ChevronsUp,
  Crosshair,
  Download,
  Flame,
  History,
  Maximize2,
  Megaphone,
  Minimize2,
  Pause,
  Star,
  Wind,
  X,
} from 'lucide-react';
import { getHeldItemById } from '../data/heldItems';
import { findStoryLevel } from '../data/story/storyCampaign';
import { ROLE_META } from '../data/pokemonSkins';
import { isShinyActive } from '../data/progression';
import { useOnlineStore } from '../store/useOnlineStore';
import { TYPE_META } from '../data/typeChart';
import { getWeaponById, WeaponId } from '../data/weapons';
import { getWeatherById } from '../data/weather';
import { HudSnapshot, InputState, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/types';
import { tr } from '../i18n';
import { PHOTO_FILTERS } from './photoFilters';
import { StoryBossBar, StoryObjectivesTracker } from './story/StoryMatchHud';
import { useGameStore } from '../store/useGameStore';
import { HeldItemSpriteIcon, RoleSpriteIcon, TypeSpriteIcon, WeaponSpriteIcon } from './AssetIcons';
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

/** Minimum time a center banner stays readable, even if the engine clears it sooner. */
const MIN_BANNER_MS = 2300;

/**
 * Keeps the engine's center banner ("Turno de X", "¡RETIRADA!", crates...) on screen for at
 * least MIN_BANNER_MS and fades it out, so quick phase changes never flash text unreadably.
 */
function useStickyBanner(text: string | null | undefined, color: string | undefined) {
  const [banner, setBanner] = useState<{ text: string; color?: string; key: number; fading: boolean } | null>(null);
  const shownAtRef = useRef(0);
  const keyRef = useRef(0);
  useEffect(() => {
    if (text) {
      keyRef.current += 1;
      shownAtRef.current = performance.now();
      setBanner({ text, color, key: keyRef.current, fading: false });
      return undefined;
    }
    const remaining = Math.max(0, MIN_BANNER_MS - (performance.now() - shownAtRef.current));
    const fadeId = window.setTimeout(() => setBanner((b) => (b ? { ...b, fading: true } : b)), remaining);
    const clearId = window.setTimeout(() => setBanner(null), remaining + 500);
    return () => {
      window.clearTimeout(fadeId);
      window.clearTimeout(clearId);
    };
  }, [text, color]);
  return banner;
}

/** How long the turn portrait card stays up (the engine's TURN_INTRO lasts 1 s; this reads better). */
const TURN_CARD_MS = 750;

interface TurnCardData {
  key: string;
  skinId: HudSnapshot['activeWormSkinId'];
  name: string;
  teamName: string;
  color: string;
  type: HudSnapshot['activeWormType'];
  role: HudSnapshot['activeWormRole'];
  hp: number;
  maxHp: number;
  tag: string | null;
  shiny: boolean;
  fading: boolean;
}

/**
 * Big portrait of the Poké-Worm whose turn starts (replaces the plain "Turno de X" text), so the
 * characters read clearly even on phones where the worms themselves are a few dozen pixels tall.
 */
function useTurnCard(hud: HudSnapshot): TurnCardData | null {
  const [card, setCard] = useState<TurnCardData | null>(null);
  const [shownKey, setShownKey] = useState<string | null>(null);
  const profile = useGameStore((s) => s.trainerProfile);
  const onlinePlayerId = useOnlineStore((s) => s.playerId);
  const inOnlineMatch = useOnlineStore((s) => s.inOnlineMatch);
  const turnKey =
    hud.phase === 'TURN_INTRO' && hud.activeWormId
      ? `${hud.activeWormId}:${hud.roundCount}:${hud.activeTeamTurnNumber}`
      : null;

  // Derived state: a new turn builds the card once (adjusting state during render, not in an effect)
  if (turnKey && turnKey !== shownKey) {
    const team = hud.teams.find((t) => t.id === hud.activeTeamId);
    const ownWorm = inOnlineMatch
      ? Boolean(onlinePlayerId) && hud.activeWormOwnerPlayerId === onlinePlayerId
      : hud.activeTeamController === 'human';
    setShownKey(turnKey);
    setCard({
      key: turnKey,
      skinId: hud.activeWormSkinId,
      name: hud.activeWormName,
      teamName: team?.name ?? '',
      color: team?.color ?? hud.bannerColor ?? '#FACC15',
      type: hud.activeWormType,
      role: hud.activeWormRole,
      hp: Math.max(0, Math.round(hud.activeWormHp)),
      maxHp: Math.max(1, hud.activeWormMaxHp),
      tag:
        hud.activeWormBotControlled || hud.activeTeamController !== 'human'
          ? /cpu/i.test(team?.name ?? '')
            ? null
            : 'CPU'
          : hud.activeWormOwnerName && hud.activeWormOwnerName !== hud.activeWormName
            ? hud.activeWormOwnerName
            : null,
      shiny: ownWorm && isShinyActive(profile, hud.activeWormSkinId),
      fading: false,
    });
  }

  useEffect(() => {
    if (!shownKey) return undefined;
    const fadeId = window.setTimeout(
      () => setCard((c) => (c && c.key === shownKey ? { ...c, fading: true } : c)),
      TURN_CARD_MS,
    );
    const clearId = window.setTimeout(
      () => setCard((c) => (c && c.key === shownKey ? null : c)),
      TURN_CARD_MS + 450,
    );
    return () => {
      window.clearTimeout(fadeId);
      window.clearTimeout(clearId);
    };
  }, [shownKey]);

  return card;
}

function TurnPortraitCard({ card }: { card: TurnCardData }) {
  const tMeta = TYPE_META[card.type];
  const rMeta = ROLE_META[card.role];
  const hpPct = Math.round((card.hp / card.maxHp) * 100);
  // The camera centres the active worm, so a centred card would hide it: lifted into the upper third on
  // normal screens; on short ones (landscape phones) the top is full of HUD, so it drops below the worm instead
  return (
    <div
      key={card.key}
      role="status"
      aria-live="polite"
      className={`animate-pop-in max-w-[92vw] mb-[34vh] short:mb-0 short:mt-[38vh] flex items-center gap-3 short:gap-2 pl-2 pr-5 py-2 short:py-1 short:pr-3 rounded-2xl bg-slate-950/95 comic-border transition-opacity duration-200 ${
        card.fading ? 'opacity-0' : 'opacity-100'
      }`}
      style={{ boxShadow: `0 0 0 3px ${card.color}55, 0 10px 30px rgba(0,0,0,0.45)` }}
    >
      <div
        className="shrink-0 rounded-xl border-2 flex items-center justify-center"
        style={{
          borderColor: card.color,
          background: `radial-gradient(circle at 50% 40%, ${tMeta.color}66 0%, rgba(15,23,42,0.95) 75%)`,
        }}
      >
        <span className="block short:hidden">
          <WormPreviewCanvas skinId={card.skinId} size={92} celebrating={false} shiny={card.shiny} />
        </span>
        <span className="hidden short:block">
          <WormPreviewCanvas skinId={card.skinId} size={58} celebrating={false} shiny={card.shiny} />
        </span>
      </div>
      <div className="min-w-0 flex flex-col gap-1 short:gap-0.5">
        <span className="text-[0.6875rem] short:text-[0.625rem] font-black uppercase tracking-widest" style={{ color: card.color }}>
          Turno de {card.teamName}
          {card.tag ? <span className="text-slate-400"> · {card.tag}</span> : null}
        </span>
        <span className="text-2xl sm:text-3xl short:text-lg font-black text-white leading-none comic-outline-sm truncate">
          {card.name}
          {card.shiny ? <span className="ml-1 text-fuchsia-300" aria-label="variocolor">✨</span> : null}
        </span>
        <span className="flex items-center gap-1.5 flex-wrap">
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[0.625rem] font-black uppercase border border-black/40"
            style={{ backgroundColor: tMeta.color, color: tMeta.textColor }}
          >
            <TypeSpriteIcon type={card.type} size={12} className="w-3 h-3" />
            {tMeta.label}
          </span>
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[0.625rem] font-black bg-slate-900 border border-slate-700"
            style={{ color: rMeta.color }}
          >
            <RoleSpriteIcon role={card.role} size={12} className="w-3 h-3" />
            {rMeta.label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[0.625rem] font-black text-slate-200 tabular-nums">
            <span className="w-14 short:w-10 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <span
                className={`block h-full ${hpPct > 50 ? 'bg-emerald-400' : hpPct > 25 ? 'bg-amber-400' : 'bg-rose-500'}`}
                style={{ width: `${hpPct}%` }}
              />
            </span>
            {card.hp} HP
          </span>
        </span>
      </div>
    </div>
  );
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

interface GameHUDProps {
  unlockAllTurn1?: boolean;
  hud: HudSnapshot;
  minimapRef: RefObject<HTMLCanvasElement | null>;
  fpsRef: RefObject<HTMLSpanElement | null>;
  canControlOverride?: boolean;
  onMinimapClick: (worldX: number, worldY: number) => void;
  onCenterCamera: () => void;
  onSetFuse: (sec: number) => void;
  onToggleAirstrikeDir: () => void;
  onSelectWeapon?: (id: WeaponId) => void;
  onRepeatLastShot?: () => void;
  onCapturePhoto?: () => void;
  onRotateGirder?: (deltaRad: number) => void;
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
  unlockAllTurn1 = false,
  onToggleAirstrikeDir,
  onSelectWeapon,
  onRepeatLastShot,
  onCapturePhoto,
  onRotateGirder,
  onTouchInput,
  onResetInputs,
}: GameHUDProps) {
  const setArsenalOpen = useGameStore((s) => s.setArsenalOpen);
  const arsenalOpen = useGameStore((s) => s.arsenalOpen);
  const narratorEnabled = useGameStore((s) => s.narratorEnabled);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setPauseOpen = useGameStore((s) => s.setPauseOpen);
  const showFps = useGameStore((s) => s.showFps);
  const textScale = useGameStore((s) => s.textScale);
  const language = useGameStore((s) => s.language);
  const touchScale = useGameStore((s) => s.touchScale);
  const touchOpacity = useGameStore((s) => s.touchOpacity);
  const touchOffsetY = useGameStore((s) => s.touchOffsetY);
  const favoriteWeapons = useGameStore((s) => s.favoriteWeapons);
  const liveToast = useGameStore((s) => s.liveToast);
  const dismissLiveToast = useGameStore((s) => s.dismissLiveToast);
  const keys = useGameStore((s) => s.keyBindings);
  const photoMode = useGameStore((s) => s.photoMode);
  const photoFilter = useGameStore((s) => s.photoFilter);
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const setPhotoFilter = useGameStore((s) => s.setPhotoFilter);
  const [favoritesTurn, setFavoritesTurn] = useState<number | null>(null);
  const favWheelOpen = favoritesTurn === hud.turnCount && canSwitchWeapon(hud.phase);
  const banner = useStickyBanner(hud.bannerText, hud.bannerColor);
  const turnCard = useTurnCard(hud);
  // Tutorial: its own guide card replaces the turn portrait
  const practice = useGameStore(s => Boolean(s.activeMatchConfig?.practice));
  const inTutorial = useGameStore((s) => Boolean(s.activeMatchConfig?.tutorial));
  // Story puzzles aim without a clock too (the engine never counts their turn down)
  const untimedLevel = useGameStore((s) => practice || Boolean(findStoryLevel(s.activeMatchConfig?.story?.levelId)?.untimed));

  useEffect(() => {
    const onToggleFav = () => setFavoritesTurn(turn => turn === hud.turnCount ? null : hud.turnCount);
    window.addEventListener('pokeworms:toggle-favorites', onToggleFav);
    return () => {
      window.removeEventListener('pokeworms:toggle-favorites', onToggleFav);
    };
  }, [hud.turnCount]);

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
  const canEquip = isHumanTurn && canSwitchWeapon(hud.phase);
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

  const activeItem = getHeldItemById(hud.activeWormHeldItem);
  const weatherDef = getWeatherById(hud.weather);
  const nextWeatherDef = getWeatherById(hud.nextWeather);
  const weapon = getWeaponById(hud.selectedWeapon);
  const weaponType = TYPE_META[weapon.type];
  const ammoCount = hud.activeTeamAmmo[weapon.id] ?? 0;
  const secondsDisplay = Math.ceil(hud.turnTimer);
  const untimed = untimedLevel && (hud.phase === 'PLAYER_CONTROL' || hud.phase === 'CHARGING');
  // Plain seconds up to 99 (custom rooms allow 60 s turns): "1:00" squeezed into the round
  // clock had to shrink to half size and was unreadable at play distance.
  const clockLong = !untimed && secondsDisplay >= 100;
  const clockText = untimed ? '∞' : clockLong
    ? `${Math.floor(secondsDisplay / 60)}:${String(secondsDisplay % 60).padStart(2, '0')}`
    : secondsDisplay;
  const timerUrgent =
    (hud.phase === 'PLAYER_CONTROL' || hud.phase === 'CHARGING') &&
    secondsDisplay <= 5;

  // Tension cues (only on the local human's turn): red edge pulse when time is running out, the
  // active worm is close to fainting, or it is the team's last worm standing.
  const humanTurn = hud.activeTeamController === 'human';
  const activeTeamHud = hud.teams.find((tm) => tm.id === hud.activeTeamId);
  const lastWormStanding = Boolean(!inTutorial && activeTeamHud && activeTeamHud.aliveCount === 1 && hud.teams.length > 1);
  const activeLowHp = hud.activeWormHp > 0 && hud.activeWormHp <= Math.max(20, hud.activeWormMaxHp * 0.25);
  const tensionLevel = !humanTurn
    ? 0
    : timerUrgent
      ? 2
      : activeLowHp || lastWormStanding
        ? 1
        : 0;
  const sdRounds = hud.suddenDeathInRounds;
  const showSdWarning = !hud.suddenDeathActive && typeof sdRounds === 'number' && sdRounds >= 1 && sdRounds <= 3;

  const windAbs = Math.abs(hud.wind);
  const windPct = Math.min(100, windAbs);
  // Faster animated stripes for stronger wind
  const windAnimSec = windAbs > 0 ? Math.max(0.22, 1.3 - (windAbs / 100) * 1.05) : 0;

  const handleMinimapPointer = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    onMinimapClick(nx * WORLD_WIDTH, ny * WORLD_HEIGHT);
  };

  // Photo Mode: hide the entire combat HUD and show only a minimal floating camera toolbar
  if (photoMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4 safe-hud">
        <div className="pointer-events-auto self-center flex flex-wrap items-center gap-2 px-3 py-2 rounded-2xl bg-slate-950/90 border border-slate-700 shadow-xl">
          <span className="inline-flex items-center gap-1.5 text-xs font-black text-sky-300 pr-1">
            <Camera className="w-4 h-4" aria-hidden="true" /> Modo Foto
          </span>
          <div className="flex items-center gap-1">
            {PHOTO_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPhotoFilter(f.id)}
                className={`px-2.5 py-1 rounded-xl text-xs font-black cursor-pointer ${
                  photoFilter === f.id
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {onCapturePhoto && (
            <button
              type="button"
              data-own-sound
              onClick={onCapturePhoto}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" /> Capturar PNG
            </button>
          )}
          <button
            type="button"
            onClick={() => setPhotoMode(false)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" /> Salir ({formatKeyCode(keys.photoMode)})
          </button>
        </div>
        <p className="self-center text-[0.6875rem] font-bold text-white/80 bg-slate-950/70 px-3 py-1 rounded-full">
          Arrastra con el ratón para mover la cámara · Rueda para zoom
        </p>
      </div>
    );
  }

  const hudScaleClass =
    textScale === 'xlarge' ? 'text-[116%]' : textScale === 'large' ? 'text-[108%]' : '';

  return (
    <div
      className={`battle-hud pointer-events-none fixed inset-0 z-20 flex flex-col justify-between gap-1 safe-hud ${hudScaleClass}`}
      data-arsenal-open={arsenalOpen || undefined}
    >
      {tensionLevel > 0 && (
        <div
          aria-hidden="true"
          data-testid="tension-vignette"
          className={`pointer-events-none fixed inset-0 -z-10 motion-safe:animate-pulse ${
            tensionLevel === 2
              ? 'shadow-[inset_0_0_90px_rgba(244,63,94,0.55)]'
              : 'shadow-[inset_0_0_70px_rgba(244,63,94,0.3)]'
          }`}
        />
      )}
      {/* TOP BAR — Grouped Compact Chips + Auto-clearing Event Ticker */}
      <div className="flex items-start justify-between gap-2">
        {/* Left: Compact Action Icons */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPauseOpen(true)}
            aria-label="Abrir pausa y ajustes"
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-xl bg-slate-950/92 hover:bg-slate-800 text-slate-100 text-xs font-black comic-border-sm cursor-pointer"
            title="Pausa (Esc)"
          >
            <Pause className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span className="hidden sm:inline short:hidden">Pausa</span>
          </button>
          <button
            type="button"
            onClick={() => setTypeChartOpen(true)}
            aria-label="Abrir Pokédex y tabla de tipos"
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-xl bg-slate-950/92 hover:bg-slate-800 text-slate-100 text-xs font-black comic-border-sm cursor-pointer"
            title="Pokédex y Tabla de Tipos"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden sm:inline short:hidden">Tipos</span>
          </button>
          <button
            type="button"
            onClick={onCenterCamera}
            aria-label={tr('hud.centerWorm', language)}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 pointer-coarse:min-w-[2.75rem] pointer-coarse:min-h-[2.75rem] rounded-xl bg-slate-950/92 hover:bg-slate-800 text-emerald-400 text-xs font-black comic-border-sm cursor-pointer"
            title={`${tr('hud.centerWorm', language)} (${formatKeyCode(keys.centerCamera)})`}
          >
            <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline short:hidden">{tr('hud.centerWorm', language)}</span>
          </button>
          {onRepeatLastShot && canControl && (
            <button
              type="button"
              onClick={onRepeatLastShot}
              aria-label="Repetir ángulo del último disparo"
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-xl bg-slate-950/92 hover:bg-slate-800 text-amber-300 text-xs font-black comic-border-sm cursor-pointer"
              title={`Repetir último disparo (${formatKeyCode(keys.repeatShot)})`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Repetir ({formatKeyCode(keys.repeatShot)})</span>
            </button>
          )}
          {fullscreenSupported && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              aria-pressed={isFullscreen}
              className="inline-flex items-center justify-center p-1.5 pointer-coarse:min-w-[2.5rem] pointer-coarse:min-h-[2.375rem] rounded-xl bg-slate-950/92 hover:bg-slate-800 text-violet-300 comic-border-sm cursor-pointer"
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

        {/* Center: Auto-clearing Event Ticker + Grouped Minimal Chips (Round+Weather, Active Worm+Stamina) */}
        <div className="hud-top-center flex-1 max-w-xl flex flex-col items-center gap-1 min-w-0">
          {/* Gloomworm's story lines already get his own box (GamemasterOverlay): no echo in the ticker */}
          {!practice && hud.tickerText && !(narratorEnabled && hud.tickerText.startsWith('Gloomworm: «')) && (
            <div className="battle-news w-full flex items-center justify-center gap-2 px-3 py-1.5 short:py-1 rounded-xl bg-slate-950/94 comic-border-sm overflow-hidden">
              <Megaphone className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-black text-amber-100 truncate tracking-wide">
                {hud.tickerText}
              </p>
            </div>
          )}

          {/* Live Achievement Unlock Toast */}
          {liveToast && (
            <button
              type="button"
              onClick={dismissLiveToast}
              className="pointer-events-auto animate-fade-in-up flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-slate-950/96 border-2 shadow-2xl cursor-pointer"
              style={{ borderColor: liveToast.color ?? '#FACC15' }}
            >
              <span className="text-sm font-black text-amber-300">{liveToast.title}</span>
              {liveToast.subtitle && (
                <span className="text-xs font-bold text-slate-200 hidden sm:inline">
                  {liveToast.subtitle}
                </span>
              )}
            </button>
          )}

          <div className="pointer-events-auto max-w-full flex flex-nowrap items-center justify-start gap-1.5 overflow-x-auto no-scrollbar *:shrink-0 *:whitespace-nowrap sm:flex-wrap sm:justify-center short:flex-nowrap short:justify-start">
            {/* Grouped Chip 1: Round + Weather */}
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl bg-slate-950/92 border border-slate-700 text-[0.65rem] font-black text-slate-100"
              title={`${weatherDef.name}: ${weatherDef.description} | Siguiente: ${nextWeatherDef.name}`}
            >
              <span className="text-amber-300">R{hud.roundCount}·T{hud.turnCount}</span>
              <span className="text-slate-600">|</span>
              <span className="text-sky-200">{weatherDef.name} ({hud.weatherTurnsLeft}t)</span>
            </span>

            {/* Grouped Chip 2: Active Worm + Type Icon + Role Icon + Stamina */}
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl bg-slate-950/92 border border-slate-700 text-[0.65rem] font-black text-white"
              title={`${hud.activeWormPassiveName}: ${hud.activeWormPassiveDesc} · Peso: ${hud.activeWormWeight}`}
            >
              <TypeSpriteIcon type={hud.activeWormType} size={14} className="w-3.5 h-3.5" />
              <RoleSpriteIcon role={hud.activeWormRole ?? 'hybrid'} size={14} className="w-3.5 h-3.5" />
              <span className="truncate max-w-[8.5rem]">
                {hud.activeWormName}
              </span>
              {(hud.activeTeamController !== 'human' || hud.activeWormBotControlled) && <span className="text-slate-400">(CPU)</span>}
              <span className="text-slate-600">|</span>
              <span className="text-sky-300 tabular-nums" title="Estamina restante">
                STM {hud.activeWormStamina}/{hud.activeWormMaxStamina}
              </span>
            </span>

            {activeItem.id !== 'none' && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl bg-slate-950/92 border text-[0.65rem] font-black ${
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
            {hud.activeWormGrudgeTargetName && (
              <span className="px-2 py-0.5 rounded-xl bg-rose-950/90 border border-rose-500 text-[0.65rem] font-black text-rose-300">
                Rencor vs {hud.activeWormGrudgeTargetName}
              </span>
            )}
            {showSdWarning && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-[0.65rem] font-black border border-black ${
                  sdRounds === 1 ? 'bg-orange-500 text-slate-950 motion-safe:animate-pulse' : 'bg-amber-300 text-slate-950'
                }`}
                aria-live="polite"
              >
                ⏳ Muerte súbita {sdRounds === 1 ? 'la próxima ronda' : `en ${sdRounds} rondas`}
              </span>
            )}
            {lastWormStanding && humanTurn && !hud.suddenDeathActive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl bg-rose-950/90 border border-rose-500 text-[0.65rem] font-black text-rose-200">
                💀 Último en pie
              </span>
            )}
            {hud.suddenDeathActive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl bg-rose-600 text-white text-[0.65rem] font-black border border-black">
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
          <StoryBossBar />
        </div>

        {/* Right: story objectives and the optional FPS badge */}
        <div className="hud-top-right shrink-0 flex flex-col items-end gap-1.5">
          <StoryObjectivesTracker />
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
        {turnCard && hud.phase === 'TURN_INTRO' && !hud.killCamActive && !inTutorial && <TurnPortraitCard card={turnCard} />}
        {/* The portrait card replaces the engine's plain "Turno de X" banner */}
        {!practice && banner && !banner.text.startsWith('Turno de ') && (
          <div
            key={banner.key}
            className={`animate-pop-in max-w-[92vw] mb-[31vh] short:mb-[20vh] px-5 py-2 short:px-3 short:py-1 rounded-xl bg-slate-950/95 comic-border text-center transition-opacity duration-500 ${
              banner.fading ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <p
              className="text-sm sm:text-xl short:text-sm font-black tracking-wide comic-outline-sm"
              style={{ color: banner.color }}
            >
              {banner.text}
            </p>
          </div>
        )}
      </div>

      {/* BOTTOM BAR — Classic Worms Arcade Corners (Timer + Team HP left, Wind + Weapon + Minimap right) */}
      <div className="flex flex-col gap-2">
        {/* Complete Touch Controls (coarse pointer OR < 1024px, customizable size/opacity/offset, >=44px targets!) */}
        {showTouchControls && canControl && (
          <div
            className="pointer-events-auto flex items-end justify-between gap-2 px-1 short:px-0"
            style={{
              opacity: touchOpacity,
              transform: `translateY(-${touchOffsetY}px) scale(${touchScale})`,
              transformOrigin: 'bottom center',
            }}
          >
            {/* Movement + aim: inverted-T pad (like keyboard arrows). Amber = walk, sky = aim */}
            <div className="grid grid-cols-3 grid-rows-2 gap-1.5 short:gap-1" role="group" aria-label="Mover y apuntar">
              <button
                type="button"
                aria-label="Subir mira"
                {...holdHandlers(onTouchInput, 'up')}
                className="game-btn col-start-2 row-start-1 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex flex-col items-center justify-center rounded-xl bg-slate-950/92 active:bg-sky-400 active:text-slate-950 text-sky-300 comic-border-sm"
              >
                <ArrowUp className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Mover izquierda"
                {...holdHandlers(onTouchInput, 'left')}
                className="game-btn col-start-1 row-start-2 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-amber-400 active:text-slate-950 text-amber-300 comic-border-sm"
              >
                <ArrowLeft className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Bajar mira"
                {...holdHandlers(onTouchInput, 'down')}
                className="game-btn col-start-2 row-start-2 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-sky-400 active:text-slate-950 text-sky-300 comic-border-sm"
              >
                <ArrowDown className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Mover derecha"
                {...holdHandlers(onTouchInput, 'right')}
                className="game-btn col-start-3 row-start-2 w-[3.25rem] h-[3rem] short:w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl bg-slate-950/92 active:bg-amber-400 active:text-slate-950 text-amber-300 comic-border-sm"
              >
                <ArrowRight className="w-6 h-6" aria-hidden="true" />
              </button>
              <span className="col-start-1 row-start-1 self-end text-center text-[0.5625rem] font-black uppercase leading-tight text-amber-300/90 pointer-events-none">
                Mover
              </span>
              <span className="col-start-3 row-start-1 self-end text-center text-[0.5625rem] font-black uppercase leading-tight text-sky-300/90 pointer-events-none">
                Apuntar
              </span>
            </div>

            {/* Actions: girder rotation (only with Rock Girder) + single Jump button + big FIRE */}
            <div className="hud-touch-actions flex items-end gap-1.5 sm:gap-2 short:gap-1.5">
              {hud.selectedWeapon === 'rock_girder' && onRotateGirder && (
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
              <button
                type="button"
                aria-label="Fuego: mantén para cargar y suelta para disparar"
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
                className="game-btn w-[5.25rem] h-[5.25rem] short:w-[4.75rem] short:h-[4.75rem] flex flex-col items-center justify-center rounded-full bg-rose-600 active:bg-rose-400 active:scale-95 text-white font-black text-base comic-border shadow-[0_0_18px_rgba(244,63,94,0.55)] transition-transform"
              >
                <Crosshair className="w-6 h-6" aria-hidden="true" />
                FUEGO
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-1.5 sm:gap-2 short:flex-nowrap">
          {/* Bottom-Left: Chunky Worms Arcade Clock + Compact Stacked Team HP Bars */}
          <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2 min-w-0">
            {/* Chunky WA Turn Timer Box (pulses red & scales up on final 5 seconds!) */}
            <div
              aria-label={untimed ? (language === 'en' ? 'No time limit' : 'Sin límite de tiempo') : `Tiempo restante: ${secondsDisplay} segundos`}
              className={`turn-clock shrink-0 min-w-[3.25rem] h-[3.125rem] sm:min-w-[3.625rem] sm:h-[3.375rem] short:min-w-[3rem] short:h-[2.75rem] flex items-center justify-center rounded-xl comic-border font-black text-2xl sm:text-3xl short:text-2xl tabular-nums transition-transform ${
                timerUrgent
                  ? 'bg-rose-600 text-white scale-110 animate-pulse ring-2 ring-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.85)]'
                  : hud.phase === 'RETREAT'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-950/94 text-amber-300'
              }`}
            >
              {hud.phase === 'PLAYER_CONTROL' ||
              hud.phase === 'CHARGING' ||
              hud.phase === 'RETREAT'
                ? <span className={clockLong ? 'text-[0.72em] px-1' : undefined}>{clockText}</span>
                : `R${hud.roundCount}`}
            </div>

            {/* Compact Stacked Team Bars */}
            <div className="scoreboard bg-slate-950/92 px-2.5 py-2 short:py-1.5 rounded-xl comic-border min-w-[9.375rem] sm:min-w-[13.4375rem] short:min-w-[11.25rem] space-y-1 short:space-y-0.5">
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
                        className="text-[0.6875rem] font-black truncate w-[4rem] min-[400px]:w-[4.625rem] sm:w-[6.25rem] short:w-[5rem]"
                        style={{ color: t.color }}
                      >
                        {isTurn ? '▶ ' : ''}
                        {t.name}
                      </span>
                      <div className="flex-1 h-3 rounded bg-slate-800 border border-black overflow-hidden">
                        <div
                          className="team-life h-full transition-[width] duration-200"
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
                          className={`chess-clock text-[0.8125rem] short:text-[0.75rem] leading-none font-black tabular-nums px-1.5 py-0.5 rounded-md border border-black/70 min-w-[2.75rem] text-center ${
                            t.chessClockRemaining <= 20
                              ? 'bg-rose-600 text-white animate-pulse'
                              : isTurn
                                ? 'bg-amber-300 text-slate-950'
                                : 'bg-slate-800 text-amber-200'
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
          <div className="hud-bottom-right pointer-events-auto flex flex-col items-end gap-1.5 max-sm:w-full max-sm:flex-row max-sm:items-stretch short:flex-row short:items-end min-w-0">
            {/* Compact Weapon Pill + Right-Click Arsenal Button */}
            <div className="equipment flex items-center gap-2 bg-slate-950/94 px-2.5 py-1.5 rounded-xl comic-border max-sm:flex-1 min-w-0"
              style={{ borderLeftColor: weaponType.color }}>
              <button
                type="button"
                onClick={() => setArsenalOpen(true)}
                disabled={!canEquip}
                aria-label={`${weapon.name}: toca para cambiar de arma`}
                title="Cambiar de arma"
                className="w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg border-2 border-black/70 shrink-0 flex items-center justify-center p-0.5 cursor-pointer disabled:cursor-default hover:ring-2 hover:ring-amber-300 active:scale-95 transition-transform"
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
              </button>

              <div className="min-w-0 sm:min-w-[6rem] flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setArsenalOpen(true)}
                    disabled={!canEquip}
                    className="font-black text-xs sm:text-sm text-white truncate cursor-pointer disabled:cursor-default hover:text-amber-200 text-left"
                  >
                    {weapon.name}
                  </button>
                  <span className="shrink-0 text-xs font-black text-amber-300">
                    {ammoCount === Infinity ? '∞' : `×${ammoCount}`}
                  </span>
                </div>

                {weapon.configurableFuse ? (
                  <div className="flex items-center gap-1 mt-1 min-w-0 overflow-x-auto no-scrollbar">
                    <span className="text-[0.6875rem] font-black text-amber-300 mr-0.5 shrink-0 short:hidden">
                      ⏱ {hud.grenadeFuse}s:
                    </span>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={!canEquip}
                        onClick={() => onSetFuse(s)}
                        title={`Explota a los ${s} segundos`}
                        className={`shrink-0 px-1.5 py-0.5 pointer-coarse:px-2 short:pointer-coarse:px-1.5 pointer-coarse:py-1 rounded text-[0.6875rem] font-black disabled:opacity-40 cursor-pointer ${
                          hud.grenadeFuse === s
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {s}s
                      </button>
                    ))}
                  </div>
                ) : weapon.id === 'thunder' ? (
                  <button
                    type="button"
                    disabled={!canEquip}
                    onClick={onToggleAirstrikeDir}
                    className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 pointer-coarse:py-1 rounded bg-amber-400/20 hover:bg-amber-400/35 disabled:opacity-40 border border-amber-400 text-[0.625rem] font-black text-amber-200 cursor-pointer"
                  >
                    {hud.airstrikeDirection === 1 ? 'Derecha →' : '← Izquierda'}
                  </button>
                ) : (
                  <p className="text-[0.625rem] text-slate-300 font-bold leading-tight">
                    {showTouchControls ? 'Toca el arma para cambiar' : `Clic Der. / ${formatKeyCode(keys.arsenal)}: cambiar`}
                  </p>
                )}
              </div>

              {/* Quick Favorites Wheel Popover */}
              {favWheelOpen && canEquip && onSelectWeapon && (
                <div
                  role="menu"
                  aria-label={tr('hud.favorites', language)}
                  className="absolute bottom-24 right-4 z-30 flex flex-wrap gap-1.5 p-2 rounded-2xl bg-slate-950/96 border-2 border-amber-400 shadow-2xl max-w-xs"
                >
                  {favoriteWeapons.map((wid, idx) => {
                    const wDef = getWeaponById(wid);
                    const cnt = hud.activeTeamAmmo[wid] ?? 0;
                    const disabled = cnt <= 0 || (!unlockAllTurn1 && wDef.unlockTurn > hud.activeTeamTurnNumber);
                    return (
                      <button
                        key={wid}
                        type="button"
                        data-own-sound
                        disabled={disabled}
                        onClick={() => {
                          onSelectWeapon(wid);
                          setFavoritesTurn(null);
                        }}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-xs font-black cursor-pointer disabled:opacity-40 ${
                          hud.selectedWeapon === wid
                            ? 'bg-amber-400 text-slate-950 border-black'
                            : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700'
                        }`}
                      >
                        <span className="text-[0.6rem] opacity-70">{idx + 1}</span>
                        <WeaponSpriteIcon weaponId={wid} fallbackGlyph={wDef.iconGlyph} size={20} className="w-5 h-5" />
                        <span className="truncate max-w-[5.5rem]">{wDef.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {onSelectWeapon && (
                <button
                  type="button"
                  onClick={() => setFavoritesTurn(favWheelOpen ? null : hud.turnCount)}
                  disabled={!canEquip}
                  aria-label={tr('hud.favorites', language)}
                  className={`shrink-0 inline-flex items-center justify-center p-1.5 pointer-coarse:min-w-[2.75rem] pointer-coarse:min-h-[2.75rem] rounded-lg border border-black font-black text-xs cursor-pointer disabled:opacity-45 ${
                    favWheelOpen ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 hover:bg-slate-700 text-amber-300'
                  }`}
                  title={`${tr('hud.favorites', language)} (Q)`}
                >
                  <Star className="w-4 h-4 fill-current" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setArsenalOpen(true)}
                disabled={!canEquip}
                aria-label="Coger otra arma (abrir arsenal)"
                className="shrink-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 pointer-coarse:min-h-[2.75rem] pointer-coarse:px-3 short:pointer-coarse:px-2 short:max-w-[6rem] short:leading-tight short:text-left rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-black text-xs comic-border-sm cursor-pointer"
                title={`Abrir Arsenal (Clic Derecho o ${formatKeyCode(keys.arsenal)})`}
              >
                <Backpack className="w-3.5 h-3.5" aria-hidden="true" /> Coger otra arma
              </button>
            </div>

            <div className="flex items-end gap-2 max-sm:items-stretch">
              {/* Classic Animated Worms Wind Bar (Bottom-Right!) */}
              <div className="bg-slate-950/94 px-2.5 py-1.5 rounded-xl comic-border min-w-[6.5rem] min-[400px]:min-w-[8rem] sm:min-w-[10.5rem] short:min-w-[8.75rem] max-sm:h-full max-sm:flex max-sm:flex-col max-sm:justify-center">
                <div className="flex items-center justify-between text-[0.6875rem] font-black text-slate-200 mb-1">
                  <span className="inline-flex items-center gap-1 text-sky-300 uppercase">
                    <Wind className="w-3.5 h-3.5" aria-hidden="true" /> {tr('hud.wind', language)}
                  </span>
                  <span className="tabular-nums text-amber-300 text-xs">
                    {hud.wind === 0 ? tr('hud.calm', language) : `${hud.wind < 0 ? '◄◄' : '►►'} ${windAbs}`}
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
