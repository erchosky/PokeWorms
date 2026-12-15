import { memo, useEffect, useRef, useState } from 'react';
import { findNext } from './useMenuGamepadNav';
import { Lock, Star, Timer, Wind, X } from 'lucide-react';
import {
  ElementType,
  getTypeEffectiveness,
  TYPE_META,
} from '../data/typeChart';
import { WEAPONS, WeaponCategory, WeaponDef, WeaponId } from '../data/weapons';
import { tr } from '../i18n';
import { recommendWeapons } from '../data/weaponAdvice';
import { useGameStore } from '../store/useGameStore';
import { TypeSpriteIcon, WeaponSpriteIcon } from './AssetIcons';

export interface WeaponArsenalProps {
  open: boolean;
  onClose: () => void;
  ammo: Record<WeaponId, number>;
  selectedWeapon: WeaponId;
  turnCount: number;
  unlockAllTurn1?: boolean;
  nearestEnemyType: ElementType | null;
  nearestEnemyName: string | null;
  grenadeFuse: number;
  onSetFuse: (sec: number) => void;
  onSelectWeapon: (id: WeaponId) => void;
}

const CATEGORY_SECTIONS: { key: WeaponCategory; label: string }[] = [
  { key: 'projectile', label: 'Proyectiles' },
  { key: 'grenade', label: 'Granadas' },
  { key: 'special', label: 'Especiales' },
  { key: 'melee', label: 'Cuerpo a cuerpo' },
  { key: 'utility', label: 'Utilidades' },
  { key: 'super', label: 'Súper Armas' },
];

/**
 * Intuitive floating Weapon Arsenal with full category names, labeled weapon tiles,
 * clear turn-unlock badges, and contextual grenade timer only for fuse weapons.
 */
export const WeaponArsenal = memo(function WeaponArsenal({
  open,
  onClose,
  ammo,
  selectedWeapon,
  turnCount,
  unlockAllTurn1 = false,
  nearestEnemyType,
  nearestEnemyName,
  grenadeFuse,
  onSetFuse,
  onSelectWeapon,
}: WeaponArsenalProps) {
  const grid = useRef<HTMLDivElement>(null);
  const [hoveredId, setHoveredId] = useState<WeaponId | null>(null);
  const favoriteWeapons = useGameStore((s) => s.favoriteWeapons);
  const toggleFavoriteWeapon = useGameStore((s) => s.toggleFavoriteWeapon);
  const language = useGameStore((s) => s.language);

  // Follow the actual rows, including partial categories and responsive column
  // counts. Only read layout on a navigation event, never during the game loop.
  useEffect(() => {
    if (!open) return;
    const navigate = (dir: string) => {
      const tiles = Array.from(grid.current?.querySelectorAll<HTMLButtonElement>('[data-weapon][aria-disabled="false"]') ?? []);
      const current = tiles.find(tile => tile.dataset.weapon === (hoveredId ?? selectedWeapon));
      if (dir === 'confirm') {
        current?.click();
        return;
      }
      const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
      const next = findNext(current ?? null, tiles, dx, dy);
      next?.focus({ preventScroll: true });
      next?.scrollIntoView?.({ block: 'nearest' });
    };
    const onGpNav = (ev: Event) => {
      const dir = (ev as CustomEvent<string>).detail;
      if (dir === 'cancel') onClose();
      else navigate(dir);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        navigate(e.key.slice(5).toLowerCase());
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pokeworms:gp-arsenal-nav', onGpNav);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pokeworms:gp-arsenal-nav', onGpNav);
    };
  }, [open, hoveredId, selectedWeapon, onClose]);

  if (!open) return null;

  const inspectedWeapon =
    WEAPONS.find((w) => w.id === (hoveredId ?? selectedWeapon)) ?? WEAPONS[0];
  const inspectedType = TYPE_META[inspectedWeapon.type];
  const inspectedLocked = !unlockAllTurn1 && inspectedWeapon.unlockTurn > turnCount;
  const inspectedEff =
    nearestEnemyType && inspectedWeapon.baseDamage > 0
      ? getTypeEffectiveness(inspectedWeapon.type, nearestEnemyType)
      : null;

  const selectedWeaponDef = WEAPONS.find((w) => w.id === selectedWeapon);
  const recommended = recommendWeapons(ammo, nearestEnemyType, turnCount, unlockAllTurn1, 4);
  const showFuseTimer = Boolean(
    inspectedWeapon.configurableFuse || selectedWeaponDef?.configurableFuse,
  );

  return (
    <div
      className="fixed inset-0 z-40 bg-slate-950/25 flex items-end justify-end safe-hud"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Arsenal de Armas"
        className="arsenal w-full max-w-[29rem] short:max-w-[32rem] max-h-full flex flex-col bg-slate-950/96 rounded-2xl comic-border text-slate-100 overflow-hidden select-none"
      >
        {/* Clean Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 short:py-1.5 bg-slate-900 border-b-2 border-black">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-black uppercase tracking-wider text-amber-300">
              Arsenal de Armas
            </span>
            {nearestEnemyName && (
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 truncate">
                Objetivo cercano: {nearestEnemyName}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar arsenal"
            className="p-2.5 pointer-coarse:p-3 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Categorized Weapon Grid with Full Category Names & Labeled Tiles */}
        <div ref={grid} className="p-3 short:p-2 short:pt-2.5 space-y-3 short:space-y-2.5 min-h-0 overflow-y-auto overscroll-contain custom-scroll">
          {/* Shortcut row: the super-effective weapons with ammo against the nearest rival */}
          {recommended.length > 0 && nearestEnemyType && (
            <div className="space-y-1.5" aria-label="Recomendadas contra este rival">
              <div className="flex items-center gap-2">
                <h3 className="text-xs short:text-[0.6875rem] font-black uppercase tracking-wider text-emerald-300 truncate">
                  Recomendadas contra {nearestEnemyName ?? TYPE_META[nearestEnemyType].label}
                </h3>
                <TypeSpriteIcon type={nearestEnemyType} size={14} className="w-3.5 h-3.5 shrink-0" />
                <div className="h-px flex-1 bg-emerald-900" />
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {recommended.map(({ weapon: w, multiplier }) => (
                  <button
                    key={w.id}
                    type="button"
                    data-weapon={w.id}
                    aria-disabled={false}
                    data-own-sound
                    onMouseEnter={() => setHoveredId(w.id)}
                    onFocus={() => setHoveredId(w.id)}
                    onClick={() => {
                      onSelectWeapon(w.id);
                      onClose();
                    }}
                    title={`${w.name}: ×${multiplier} contra ${TYPE_META[nearestEnemyType].label}`}
                    className={`shrink-0 inline-flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl border-2 cursor-pointer ${
                      selectedWeapon === w.id ? 'bg-amber-400/20 border-amber-400' : 'bg-emerald-950/70 border-emerald-600 hover:border-emerald-300'
                    }`}
                  >
                    <WeaponSpriteIcon weaponId={w.id} fallbackGlyph={w.iconGlyph} size={26} className="w-7 h-7" lowPriority />
                    <span className="text-left leading-tight">
                      <span className="block text-[0.6875rem] font-extrabold text-white whitespace-nowrap">{w.name}</span>
                      <span className="block text-[0.625rem] font-black text-emerald-300">
                        ↑×{multiplier} · {ammo[w.id] === Infinity ? '∞' : `×${ammo[w.id]}`}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {CATEGORY_SECTIONS.map((section) => {
            const items = WEAPONS.filter((w) => w.category === section.key);
            if (items.length === 0) return null;
            return (
              <div key={section.key} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs short:text-[0.6875rem] font-black uppercase tracking-wider text-slate-300">
                    {section.label}
                  </h3>
                  <div className="h-px flex-1 bg-slate-800" />
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 short:grid-cols-5 gap-2 gap-y-3 short:gap-x-1.5">
                  {items.map((w: WeaponDef) => {
                    const count = ammo[w.id] ?? 0;
                    const locked = !unlockAllTurn1 && w.unlockTurn > turnCount;
                    const empty = count <= 0;
                    const disabled = locked || empty;
                    const isSelected = selectedWeapon === w.id;
                    const tMeta = TYPE_META[w.type];
                    const eff =
                      nearestEnemyType && w.baseDamage > 0
                        ? getTypeEffectiveness(w.type, nearestEnemyType)
                        : null;

                    return (
                      <div key={w.id} className="relative flex min-w-0">
                        <button
                          data-weapon={w.id}
                          aria-pressed={isSelected}
                          type="button"
                          data-own-sound
                          aria-disabled={disabled}
                          onMouseEnter={() => setHoveredId(w.id)}
                          onFocus={() => setHoveredId(w.id)}
                          onClick={() => {
                            setHoveredId(w.id);
                            if (disabled) return;
                            onSelectWeapon(w.id);
                            onClose();
                          }}
                          title={
                            locked
                              ? `${w.name} — Disponible en el turno ${w.unlockTurn}`
                              : empty
                                ? `${w.name} — ${tr('hud.outOfAmmo', language)}`
                                : `${w.name}: ${w.description}`
                          }
                          className={`relative w-full min-w-0 scroll-my-3 px-1.5 pt-2 pb-1.5 short:px-1 short:pt-1.5 short:pb-1 rounded-xl border-2 flex flex-col items-center justify-between gap-1 transition-transform ${
                            disabled
                              ? 'bg-slate-900/90 border-slate-800 opacity-55 cursor-not-allowed'
                              : isSelected
                                ? 'bg-amber-400/20 border-amber-400 scale-[1.03] cursor-pointer'
                                : 'bg-slate-800/95 border-black hover:border-sky-400 hover:scale-[1.03] cursor-pointer'
                          }`}
                        >
                          {/* Top-left effectiveness pill */}
                          {!disabled && eff && eff.category === 'super' && (
                            <span
                              className="absolute -top-1.5 left-0 px-1.5 py-0.5 rounded-md bg-emerald-400 text-slate-950 text-[0.6875rem] short:text-[0.5625rem] font-black border border-black leading-none whitespace-nowrap"
                              title={`Súper eficaz contra ${nearestEnemyName ?? 'objetivo'}`}
                            >
                              ↑×{eff.multiplier}
                            </span>
                          )}
                          {!disabled && eff && (eff.category === 'weak' || eff.category === 'immune') && (
                            <span
                              className="absolute -top-1.5 left-0 px-1.5 py-0.5 rounded-md bg-rose-900 text-rose-100 text-[0.6875rem] short:text-[0.5625rem] font-black border border-black leading-none whitespace-nowrap"
                              title={`Poco eficaz contra ${nearestEnemyName ?? 'objetivo'}`}
                            >
                              ↓×{eff.multiplier}
                            </span>
                          )}

                          {/* Top-right ammo or Turn unlock badge */}
                          <span
                            className={`absolute -top-1.5 right-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 short:px-1 rounded-md text-[0.6875rem] short:text-[0.5625rem] font-black border border-black leading-none whitespace-nowrap ${
                              locked
                                ? 'bg-slate-950 text-amber-300'
                                : count === Infinity
                                  ? 'bg-emerald-500 text-slate-950'
                                  : empty
                                    ? 'bg-rose-700 text-white'
                                    : 'bg-slate-950 text-amber-300'
                            }`}
                          >
                            {locked ? (
                              <>
                                <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                <span>Turno {w.unlockTurn}</span>
                              </>
                            ) : count === Infinity ? (
                              '∞'
                            ) : empty ? (
                              tr('hud.outOfAmmo', language)
                            ) : (
                              `×${count}`
                            )}
                          </span>

                          {/* Weapon Icon */}
                          <span
                            className="w-11 h-11 short:w-9 short:h-9 rounded-lg flex items-center justify-center p-1 shrink-0"
                            style={{
                              background: `radial-gradient(circle at 50% 50%, ${tMeta.color}44 0%, rgba(15, 23, 42, 0.45) 78%)`,
                              color: tMeta.textColor,
                            }}
                          >
                            <WeaponSpriteIcon
                              weaponId={w.id}
                              fallbackGlyph={w.iconGlyph}
                              size={38}
                              className="w-9 h-9 short:w-7 short:h-7"
                              lowPriority
                            />
                          </span>

                          {/* Always-visible Weapon Name (works cleanly on mobile without hover!) */}
                          <span className="w-full text-center text-[0.75rem] short:text-[0.6875rem] font-extrabold text-slate-100 leading-tight line-clamp-2">
                            {w.name}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Favorito ${w.name}`}
                          aria-pressed={favoriteWeapons.includes(w.id)}
                          onClick={() => toggleFavoriteWeapon(w.id)}
                          className="arsenal-pin"
                        >
                          <Star aria-hidden="true" size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Contextual Grenade Timer — shown ONLY when Bomba Germen (configurableFuse) is selected or inspected */}
        {showFuseTimer && (
          <div className="shrink-0 px-3.5 py-2 short:py-1 bg-amber-950/45 border-t border-amber-500/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
              <Timer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Temporizador ⏱ {grenadeFuse}s</span>
              <span className="text-[0.7rem] font-semibold text-amber-100/80 hidden sm:inline">
                (explota a los {grenadeFuse}s tras lanzarla)
              </span>
            </div>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSetFuse(s)}
                  className={`px-2 py-1 pointer-coarse:px-2.5 pointer-coarse:py-1.5 rounded-lg text-xs font-black border cursor-pointer transition-colors ${
                    grenadeFuse === s
                      ? 'bg-amber-400 text-slate-950 border-black'
                      : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-amber-400'
                  }`}
                >
                  {s}s
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Info Footer for Inspected / Selected Weapon */}
        <div className="shrink-0 px-3.5 py-2.5 short:py-1.5 bg-slate-900 border-t-2 border-black flex items-center gap-3 short:gap-2">
          <div
            className="w-12 h-12 short:w-9 short:h-9 shrink-0 rounded-xl border-2 border-black flex items-center justify-center p-1"
            style={{
              background: `radial-gradient(circle at 50% 50%, ${inspectedType.color}55 0%, rgba(15, 23, 42, 0.9) 85%)`,
            }}
          >
            <WeaponSpriteIcon
              weaponId={inspectedWeapon.id}
              fallbackGlyph={inspectedWeapon.iconGlyph}
              size={40}
              className="w-10 h-10 short:w-7 short:h-7"
              lowPriority
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1 short:space-y-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-black uppercase border border-black/40 shrink-0"
                  style={{
                    backgroundColor: inspectedType.color,
                    color: inspectedType.textColor,
                  }}
                >
                  <TypeSpriteIcon type={inspectedWeapon.type} size={13} className="w-3.5 h-3.5" />
                  {inspectedType.label}
                </span>
                <span className="font-black text-sm text-white truncate">
                  {inspectedWeapon.name}
                </span>
                {inspectedWeapon.affectedByWind > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-sky-300 shrink-0"
                    title="Le afecta el viento"
                  >
                    <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0 text-xs font-black">
                {inspectedWeapon.baseDamage > 0 && (
                  <span className="text-amber-300">
                    Daño {inspectedWeapon.baseDamage}
                  </span>
                )}
                {inspectedLocked && (
                  <span className="text-amber-200">
                    Desbloquea en Turno {inspectedWeapon.unlockTurn}
                  </span>
                )}
                {!inspectedLocked &&
                  inspectedEff &&
                  inspectedEff.category !== 'neutral' &&
                  nearestEnemyName && (
                    <span
                      className={
                        inspectedEff.category === 'super'
                          ? 'text-emerald-400'
                          : 'text-rose-300'
                      }
                    >
                      vs {nearestEnemyName}: ×{inspectedEff.multiplier}
                    </span>
                  )}
              </div>
            </div>
            <p className="text-xs short:text-[0.6875rem] text-slate-200 leading-snug short:line-clamp-1">
              {inspectedWeapon.description}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
});
