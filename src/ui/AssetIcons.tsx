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
  Sparkles,
  Sprout,
  Sun,
  Swords,
  Zap,
} from 'lucide-react';
import { getHeldItemById, HeldItemId } from '../data/heldItems';
import { WeaponId } from '../data/weapons';
import { getHeldItemIconUrl, getWeaponIconUrl } from '../renderer/AssetLoader';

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

/**
 * Displays the custom comic-illustrated weapon sprite with graceful fallback to Lucide icon.
 */
export function WeaponSpriteIcon({
  weaponId,
  fallbackGlyph,
  size = 32,
  className = '',
  lowPriority = false,
}: WeaponSpriteIconProps) {
  const [failedId, setFailedId] = useState<WeaponId | null>(null);

  if (failedId === weaponId) {
    return renderWeaponFallbackGlyph(fallbackGlyph, className || 'w-5 h-5');
  }

  return (
    <img
      src={getWeaponIconUrl(weaponId)}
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

/**
 * Displays the custom comic-illustrated held item sprite (Focus Sash, Leftovers, Heavy Boots, Air Balloon)
 * with graceful fallback to its emoji when unavailable.
 */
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
    return (
      <span aria-hidden="true" className="leading-none">
        {getHeldItemById(itemId).emoji}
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
