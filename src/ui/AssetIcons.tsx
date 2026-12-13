import { useState } from 'react';
import {
  Anchor,
  CircleDot,
  Disc,
  Droplets,
  Flame,
  FlaskConical,
  Ghost,
  Orbit,
  Pickaxe,
  Shield,
  Sparkles,
  Sprout,
  Sun,
  Swords,
  Zap,
} from 'lucide-react';
import { getHeldItemById, HeldItemId } from '../data/heldItems';
import { PokemonRole } from '../data/pokemonSkins';
import { ElementType, TYPE_META } from '../data/typeChart';
import { WeaponId } from '../data/weapons';
import {
  getHeldItemIconUrl,
  getLogoUrl,
  getRoleIconUrl,
  getTypeIconUrl,
  getWeaponIconUrl,
} from '../renderer/AssetLoader';
import { useGameStore } from '../store/useGameStore';

export function renderWeaponFallbackGlyph(glyph: string, className = 'w-5 h-5') {
  switch (glyph) {
    case 'flame':
      return <Flame className={className} />;
    case 'droplets':
      return <Droplets className={className} />;
    case 'sprout':
      return <Sprout className={className} />;
    case 'biohazard':
      return <FlaskConical className={className} />;
    case 'ghost':
      return <Ghost className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'circle-dot':
      return <CircleDot className={className} />;
    case 'swords':
      return <Swords className={className} />;
    case 'pickaxe':
      return <Pickaxe className={className} />;
    case 'anchor':
      return <Anchor className={className} />;
    case 'orbit':
      return <Orbit className={className} />;
    case 'sun':
      return <Sun className={className} />;
    case 'disc':
      return <Disc className={className} />;
    case 'shield':
      return <Shield className={className} />;
    default:
      return <Flame className={className} />;
  }
}

interface WeaponSpriteIconProps {
  weaponId: WeaponId;
  fallbackGlyph: string;
  size?: number;
  className?: string;
  lowPriority?: boolean;
}

export function WeaponSpriteIcon({
  weaponId,
  fallbackGlyph,
  size = 32,
  className = '',
  lowPriority = false,
}: WeaponSpriteIconProps) {
  const [failedId, setFailedId] = useState<WeaponId | null>(null);
  const src = getWeaponIconUrl(weaponId);

  if (!src || failedId === weaponId) {
    return renderWeaponFallbackGlyph(fallbackGlyph, className || 'w-5 h-5');
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      decoding="async"
      fetchPriority={lowPriority ? 'low' : undefined}
      draggable={false}
      onError={() => setFailedId(weaponId)}
      className={`object-contain select-none pointer-events-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.75)] ${className}`}
    />
  );
}

interface HeldItemSpriteIconProps {
  itemId?: HeldItemId;
  size?: number;
  className?: string;
  lowPriority?: boolean;
}

export function HeldItemSpriteIcon({
  itemId,
  size = 18,
  className = '',
  lowPriority = false,
}: HeldItemSpriteIconProps) {
  const [failedId, setFailedId] = useState<HeldItemId | null>(null);

  if (!itemId || itemId === 'none') {
    return null;
  }

  if (failedId === itemId) {
    const def = getHeldItemById(itemId);
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center rounded-full text-[0.625rem] font-black text-white px-1"
        style={{ backgroundColor: def.color, minWidth: size, height: size }}
      >
        {def.shortName.slice(0, 1)}
      </span>
    );
  }

  return (
    <img
      src={getHeldItemIconUrl(itemId)}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      decoding="async"
      fetchPriority={lowPriority ? 'low' : undefined}
      draggable={false}
      onError={() => setFailedId(itemId)}
      className={`inline-block object-contain select-none pointer-events-none shrink-0 ${className}`}
    />
  );
}

interface TypeSpriteIconProps {
  type: ElementType;
  size?: number;
  className?: string;
  decorative?: boolean;
}

/**
 * Illustrated elemental medallion icon (also serves as colorblind-accessible type shape).
 */
export function TypeSpriteIcon({
  type,
  size = 18,
  className = '',
  decorative = true,
}: TypeSpriteIconProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        aria-hidden={decorative ? 'true' : undefined}
        className={`inline-flex items-center justify-center rounded-full text-[0.5625rem] font-black text-white shrink-0 ${className}`}
        style={{ backgroundColor: TYPE_META[type].color, width: size, height: size }}
      >
        {TYPE_META[type].label.slice(0, 1)}
      </span>
    );
  }

  return (
    <img
      src={getTypeIconUrl(type)}
      alt={decorative ? '' : TYPE_META[type].label}
      aria-hidden={decorative ? 'true' : undefined}
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={`inline-block object-contain select-none pointer-events-none shrink-0 ${className}`}
    />
  );
}

interface RoleSpriteIconProps {
  role: PokemonRole;
  size?: number;
  className?: string;
}

export function RoleSpriteIcon({ role, size = 18, className = '' }: RoleSpriteIconProps) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <Shield className={className || 'w-4 h-4'} aria-hidden="true" />;
  }
  return (
    <img
      src={getRoleIconUrl(role)}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={`inline-block object-contain select-none pointer-events-none shrink-0 ${className}`}
    />
  );
}

export function PokeWormsLogo({ className = 'h-20 sm:h-24 w-auto' }: { className?: string }) {
  const ultra = useGameStore((s) => s.particleQuality === 'ultra');
  const [ultraFailed, setUltraFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  const useUltra = ultra && !ultraFailed;

  if (failed) {
    return (
      <span className="font-black tracking-tight text-4xl sm:text-6xl bg-gradient-to-b from-yellow-300 via-amber-400 to-rose-500 bg-clip-text text-transparent drop-shadow">
        POKÉWORMS
      </span>
    );
  }
  return (
    <img
      src={getLogoUrl(useUltra)}
      alt="PokéWorms"
      decoding="async"
      fetchPriority="high"
      draggable={false}
      onError={() => {
        if (useUltra) {
          setUltraFailed(true);
        } else {
          setFailed(true);
        }
      }}
      className={`object-contain select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)] ${className}`}
    />
  );
}
