import { memo, useEffect, useState } from 'react';
import { Lock, Wind, X } from 'lucide-react';
import {
  ElementType,
  getTypeEffectiveness,
  TYPE_META,
} from '../data/typeChart';
import { WEAPONS, WeaponCategory, WeaponDef, WeaponId } from '../data/weapons';
import { renderWeaponFallbackGlyph, TypeSpriteIcon, WeaponSpriteIcon } from './AssetIcons';

interface WeaponArsenalProps {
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

const CATEGORY_ROWS: { key: WeaponCategory; short: string }[] = [
  { key: 'projectile', short: 'PROY' },
  { key: 'grenade', short: 'GRAN' },
  { key: 'special', short: 'ESP' },
  { key: 'melee', short: 'CAC' },
  { key: 'utility', short: 'UTIL' },
  { key: 'super', short: 'SÚPER' },
];

export function renderWeaponIcon(glyph: string, className = 'w-5 h-5') {
  return renderWeaponFallbackGlyph(glyph, className);
}

/**
 * Compact right-click Weapon Grid floating cleanly on the right side without obscuring the battlefield.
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
  const [hoveredId, setHoveredId] = useState<WeaponId | null>(null);

  // Allow Gamepad D-pad/stick + A/B navigation inside the Arsenal dialog
  useEffect(() => {
    if (!open) return;
    const onGpNav = (ev: Event) => {
      const dir = (ev as CustomEvent<'left' | 'right' | 'up' | 'down' | 'confirm' | 'cancel'>).detail;
      if (dir === 'cancel') {
        onClose();
        return;
      }
      const usable = WEAPONS.filter(
        (w) => (unlockAllTurn1 || w.unlockTurn <= turnCount) && (ammo[w.id] ?? 0) !== 0,
      );
      if (usable.length === 0) return;
      const curId = hoveredId ?? selectedWeapon;
      const idx = Math.max(0, usable.findIndex((w) => w.id === curId));
      if (dir === 'confirm') {
        const chosen = usable[idx];
        if (chosen) {
          onSelectWeapon(chosen.id);
          onClose();
        }
        return;
      }
      const step = dir === 'left' ? -1 : dir === 'right' ? 1 : dir === 'up' ? -4 : 4;
      const next = usable[(idx + step + usable.length) % usable.length];
      if (next) setHoveredId(next.id);
    };
    window.addEventListener('pokeworms:gp-arsenal-nav', onGpNav);
    return () => window.removeEventListener('pokeworms:gp-arsenal-nav', onGpNav);
  }, [open, hoveredId, selectedWeapon, ammo, turnCount, unlockAllTurn1, onSelectWeapon, onClose]);

  if (!open) return null;

  const inspectedWeapon =
    WEAPONS.find((w) => w.id === (hoveredId ?? selectedWeapon)) ?? WEAPONS[0];
  const inspectedType = TYPE_META[inspectedWeapon.type];
  const inspectedEff =
    nearestEnemyType && inspectedWeapon.baseDamage > 0
      ? getTypeEffectiveness(inspectedWeapon.type, nearestEnemyType)
      : null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-end safe-hud"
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
        className="w-full max-w-[22.5rem] short:max-w-[28.75rem] max-h-full flex flex-col bg-slate-950/96 rounded-2xl comic-border text-slate-100 overflow-hidden select-none"
      >
        {/* Classic WA Header + Quick Fuse Buttons */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 short:py-1.5 bg-slate-900 border-b-2 border-black">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-amber-300">
              Arsenal
            </span>
            <div className="flex items-center gap-0.5 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-700">
              <span className="text-[0.5625rem] font-black text-slate-400 mr-1">
                MECHA
              </span>
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSetFuse(s)}
                  className={`w-4 h-4 pointer-coarse:w-7 pointer-coarse:h-7 pointer-coarse:text-xs rounded text-[0.625rem] font-black cursor-pointer ${
                    grenadeFuse === s
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar arsenal"
            className="p-1 pointer-coarse:p-2 rounded bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Classic Row-by-Category Square Tile Grid */}
        <div className="p-2.5 space-y-1.5 min-h-0 overflow-y-auto overscroll-contain custom-scroll">
          {CATEGORY_ROWS.map((row) => {
            const items = WEAPONS.filter((w) => w.category === row.key);
            if (items.length === 0) return null;
            return (
              <div key={row.key} className="flex items-center gap-1.5">
                <span className="w-11 shrink-0 text-[0.5625rem] font-black uppercase text-slate-400 text-right pr-1">
                  {row.short}
                </span>
                <div className="flex flex-wrap gap-1.5 flex-1">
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
                      <button
                        key={w.id}
                        type="button"
                        disabled={disabled}
                        onMouseEnter={() => setHoveredId(w.id)}
                        onFocus={() => setHoveredId(w.id)}
                        onClick={() => {
                          onSelectWeapon(w.id);
                          onClose();
                        }}
                        title={w.name}
                        className={`relative w-12 h-12 rounded-lg border-2 flex items-center justify-center transition-transform overflow-visible ${
                          disabled
                            ? 'bg-slate-900 border-slate-800 opacity-40 cursor-not-allowed'
                            : isSelected
                              ? 'bg-amber-400/25 border-amber-400 scale-105 cursor-pointer'
                              : 'bg-slate-800/95 border-black hover:border-sky-400 hover:scale-105 cursor-pointer'
                        }`}
                      >
                        <span
                          className="w-10 h-10 rounded-md flex items-center justify-center p-0.5"
                          style={{
                            background: `radial-gradient(circle at 50% 50%, ${tMeta.color}44 0%, rgba(15, 23, 42, 0.45) 78%)`,
                            color: tMeta.textColor,
                          }}
                        >
                          <WeaponSpriteIcon
                            weaponId={w.id}
                            fallbackGlyph={w.iconGlyph}
                            size={36}
                            className="w-9 h-9"
                            lowPriority
                          />
                        </span>

                        {/* Corner ammo or lock badge */}
                        <span
                          className={`absolute -bottom-1 -right-1 px-1 rounded text-[0.5625rem] font-black border border-black leading-tight ${
                            locked
                              ? 'bg-slate-900 text-amber-300'
                              : count === Infinity
                                ? 'bg-emerald-500 text-slate-950'
                                : empty
                                  ? 'bg-rose-700 text-white'
                                  : 'bg-slate-950 text-amber-300'
                          }`}
                        >
                          {locked ? (
                            <Lock className="w-2.5 h-2.5 inline" />
                          ) : count === Infinity ? (
                            '∞'
                          ) : (
                            count
                          )}
                        </span>

                        {/* Effectiveness indicator against nearest targeted enemy (Discoverability + Colorblind arrows!) */}
                        {!disabled && eff && eff.category === 'super' && (
                          <span
                            className="absolute -top-1.5 -left-1.5 px-1 rounded bg-emerald-400 text-slate-950 text-[0.55rem] font-black border border-black leading-tight"
                            title={`Súper eficaz contra ${nearestEnemyName ?? 'objetivo'}`}
                          >
                            ↑×{eff.multiplier}
                          </span>
                        )}
                        {!disabled && eff && (eff.category === 'weak' || eff.category === 'immune') && (
                          <span
                            className="absolute -top-1.5 -left-1.5 px-1 rounded bg-rose-900 text-rose-200 text-[0.55rem] font-black border border-black leading-tight"
                            title={`Poco eficaz contra ${nearestEnemyName ?? 'objetivo'}`}
                          >
                            ↓×{eff.multiplier}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Classic Info Footer for Hovered Weapon with Illustrated Armory Preview */}
        <div className="shrink-0 px-3 py-2 short:py-1.5 bg-slate-900 border-t-2 border-black flex items-center gap-2.5">
          <div
            className="w-11 h-11 shrink-0 rounded-xl border-2 border-black flex items-center justify-center p-1"
            style={{
              background: `radial-gradient(circle at 50% 50%, ${inspectedType.color}55 0%, rgba(15, 23, 42, 0.9) 85%)`,
            }}
          >
            <WeaponSpriteIcon
              weaponId={inspectedWeapon.id}
              fallbackGlyph={inspectedWeapon.iconGlyph}
              size={38}
              className="w-9 h-9"
              lowPriority
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[0.5625rem] font-black uppercase border border-black/40 shrink-0"
                  style={{
                    backgroundColor: inspectedType.color,
                    color: inspectedType.textColor,
                  }}
                >
                  <TypeSpriteIcon type={inspectedWeapon.type} size={12} className="w-3 h-3" />
                  {inspectedType.label}
                </span>
                <span className="font-black text-xs text-white truncate">
                  {inspectedWeapon.name}
                </span>
                {inspectedWeapon.affectedByWind > 0 && (
                  <Wind className="w-3 h-3 text-sky-300 shrink-0" />
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0 text-[0.625rem] font-black">
                {inspectedWeapon.baseDamage > 0 && (
                  <span className="text-amber-300">
                    DMG {inspectedWeapon.baseDamage}
                  </span>
                )}
                {inspectedEff && inspectedEff.category !== 'neutral' && nearestEnemyName && (
                  <span
                    className={
                      inspectedEff.category === 'super'
                        ? 'text-emerald-400'
                        : 'text-slate-400'
                    }
                  >
                    vs {nearestEnemyName}: ×{inspectedEff.multiplier}
                  </span>
                )}
              </div>
            </div>
            <p className="text-[0.6875rem] text-slate-300 leading-snug short:line-clamp-2">
              {inspectedWeapon.description}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
});
