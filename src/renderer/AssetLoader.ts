import { BiomeId } from '../data/biomes';
import { HeldItemId } from '../data/heldItems';
import { PokemonRole } from '../data/pokemonSkins';
import { ElementType } from '../data/typeChart';
import { WeaponId } from '../data/weapons';

export type CrateSpriteId =
  | 'medkit'
  | 'ammo'
  | 'berry'
  | 'mine_idle'
  | 'mine_triggered'
  | 'parachute';

export type ProjectileSpriteId =
  | 'seed_bomb'
  | 'sludge_bomb'
  | 'shadow_ball'
  | 'draco_meteor'
  | 'rolling_voltorb'
  | 'super_pokeball';

export type FxSpriteId =
  | 'explosion_puff'
  | 'star_bounce'
  | 'splash_water'
  | 'splash_lava'
  | 'teleport_spark'
  | 'smoke_puff';

export type ActiveHeldItemId = Exclude<HeldItemId, 'none'>;

export interface DecodedPixelTile {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface BiomeTexturePack {
  soil: DecodedPixelTile | null;
  rock: DecodedPixelTile | null;
  soft: DecodedPixelTile | null;
  hard: DecodedPixelTile | null;
  crust: DecodedPixelTile | null;
}

type AssetLoadListener = () => void;
type BiomeLoadListener = (biomeId: BiomeId) => void;

const BIOME_PREFIX: Record<BiomeId, string> = {
  kanto_meadow: 'kanto',
  cinnabar_volcano: 'volcano',
  seafoam_islands: 'seafoam',
  lavender_tower: 'lavender',
  viridian_ruins: 'kanto',
  cerulean_caverns: 'seafoam',
};

const SVG_HELD_ITEMS = new Set<string>([
  'life_orb',
  'assault_vest',
  'choice_scarf',
  'rocky_helmet',
]);

const SVG_WEAPONS = new Set<string>(['rock_girder']);

const TERRAIN_TILE_SIZE = 256;
const TERRAIN_CRUST_WIDTH = 512;
const TERRAIN_CRUST_HEIGHT = 34;

export function getPublicAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  const clean = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${normalized}${clean}`;
}

export function getWeaponIconUrl(weaponId: WeaponId): string {
  const ext = SVG_WEAPONS.has(weaponId) ? 'svg' : 'png';
  return getPublicAssetUrl(`sprites/weapons/icons/${weaponId}.${ext}`);
}

export function getHeldItemIconUrl(itemId: ActiveHeldItemId): string {
  const ext = SVG_HELD_ITEMS.has(itemId) ? 'svg' : 'webp';
  return getPublicAssetUrl(`sprites/items/${itemId}.${ext}`);
}

export function getTypeIconUrl(type: ElementType): string {
  return getPublicAssetUrl(`sprites/types/${type}.webp`);
}

export function getRoleIconUrl(role: PokemonRole): string {
  return getPublicAssetUrl(`sprites/roles/${role}.webp`);
}

export function getLogoUrl(): string {
  return getPublicAssetUrl('sprites/ui/logo.webp');
}

const PROJECTILE_SPRITE_SET = new Set<string>([
  'seed_bomb',
  'sludge_bomb',
  'shadow_ball',
  'draco_meteor',
  'rolling_voltorb',
  'super_pokeball',
]);

export function hasProjectileSprite(weaponId: WeaponId): weaponId is ProjectileSpriteId {
  return PROJECTILE_SPRITE_SET.has(weaponId);
}

/**
 * Unified lazy asset loader with WebP-first delivery and automatic Canvas/PNG fallback.
 */
class AssetLoaderImpl {
  private images = new Map<string, HTMLImageElement>();
  private loading = new Set<string>();
  private failed = new Set<string>();
  private retries = new Map<string, number>();

  private biomePacks = new Map<BiomeId, BiomeTexturePack>();
  private biomeRequested = new Set<BiomeId>();
  private listeners = new Set<AssetLoadListener>();
  private biomeListeners = new Set<BiomeLoadListener>();

  private requestImage(
    key: string,
    relPath: string,
    onLoaded?: (img: HTMLImageElement) => void,
    fallbackRelPath?: string,
  ): HTMLImageElement | null {
    const existing = this.images.get(key);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    if (typeof Image === 'undefined' || this.loading.has(key) || this.failed.has(key)) {
      return null;
    }
    this.loading.add(key);
    this.loadImageWithRetry(key, relPath, onLoaded, fallbackRelPath);
    return null;
  }

  private loadImageWithRetry(
    key: string,
    relPath: string,
    onLoaded?: (img: HTMLImageElement) => void,
    fallbackRelPath?: string,
  ): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.loading.delete(key);
      this.failed.delete(key);
      this.images.set(key, img);
      onLoaded?.(img);
      this.notifyListeners();
    };
    img.onerror = () => {
      const count = (this.retries.get(key) ?? 0) + 1;
      this.retries.set(key, count);
      if (count === 1 && fallbackRelPath) {
        this.loadImageWithRetry(key, fallbackRelPath, onLoaded);
      } else if (count <= 2 && typeof window !== 'undefined') {
        window.setTimeout(
          () => this.loadImageWithRetry(key, fallbackRelPath ?? relPath, onLoaded),
          700 * count,
        );
      } else {
        this.loading.delete(key);
        this.failed.add(key);
      }
    };
    img.src = getPublicAssetUrl(relPath);
  }

  private decodeImageToPixels(
    img: HTMLImageElement,
    width: number,
    height: number,
  ): DecodedPixelTile | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      return { width, height, data: imgData.data };
    } catch {
      return null;
    }
  }

  getHeldWeapon(weaponId: WeaponId): HTMLImageElement | null {
    const ext = SVG_WEAPONS.has(weaponId) ? 'svg' : 'png';
    return this.requestImage(`weapon_held:${weaponId}`, `sprites/weapons/held/${weaponId}.${ext}`);
  }

  getProjectile(weaponId: ProjectileSpriteId): HTMLImageElement | null {
    return this.requestImage(`projectile:${weaponId}`, `sprites/projectiles/${weaponId}.png`);
  }

  getCrate(crateId: CrateSpriteId): HTMLImageElement | null {
    return this.requestImage(
      `crate:${crateId}`,
      `sprites/crates/${crateId}.webp`,
      undefined,
      `sprites/crates/${crateId}.png`,
    );
  }

  getHeldItem(itemId: ActiveHeldItemId): HTMLImageElement | null {
    if (SVG_HELD_ITEMS.has(itemId)) {
      return this.requestImage(`item:${itemId}`, `sprites/items/${itemId}.svg`);
    }
    return this.requestImage(
      `item:${itemId}`,
      `sprites/items/${itemId}.webp`,
      undefined,
      `sprites/items/${itemId}.png`,
    );
  }

  getFx(fxId: FxSpriteId): HTMLImageElement | null {
    return this.requestImage(
      `fx:${fxId}`,
      `sprites/fx/${fxId}.webp`,
      undefined,
      `sprites/fx/${fxId}.png`,
    );
  }

  getTypeIcon(type: ElementType): HTMLImageElement | null {
    return this.requestImage(
      `type:${type}`,
      `sprites/types/${type}.webp`,
      undefined,
      `sprites/types/${type}.png`,
    );
  }

  getRoleIcon(role: PokemonRole): HTMLImageElement | null {
    return this.requestImage(
      `role:${role}`,
      `sprites/roles/${role}.webp`,
      undefined,
      `sprites/roles/${role}.png`,
    );
  }

  getBiomeTextures(biomeId: BiomeId): BiomeTexturePack {
    let pack = this.biomePacks.get(biomeId);
    if (!pack) {
      pack = { soil: null, rock: null, soft: null, hard: null, crust: null };
      this.biomePacks.set(biomeId, pack);
    }
    if (!this.biomeRequested.has(biomeId) && typeof Image !== 'undefined') {
      this.biomeRequested.add(biomeId);
      const prefix = BIOME_PREFIX[biomeId] ?? 'kanto';
      const slots: Array<{
        slot: keyof BiomeTexturePack;
        webp: string;
        fallback: string;
        w: number;
        h: number;
      }> = [
        { slot: 'soil', webp: `sprites/terrain/${prefix}_soil.webp`, fallback: `sprites/terrain/${prefix}_soil.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'rock', webp: `sprites/terrain/${prefix}_rock.webp`, fallback: `sprites/terrain/${prefix}_rock.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'soft', webp: `sprites/terrain/${prefix}_soft.webp`, fallback: `sprites/terrain/${prefix}_soft.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'hard', webp: `sprites/terrain/${prefix}_hard.webp`, fallback: `sprites/terrain/${prefix}_hard.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'crust', webp: `sprites/terrain/${prefix}_crust.webp`, fallback: `sprites/terrain/${prefix}_crust.png`, w: TERRAIN_CRUST_WIDTH, h: TERRAIN_CRUST_HEIGHT },
      ];

      for (const entry of slots) {
        const key = `terrain:${biomeId}:${entry.slot}`;
        this.requestImage(
          key,
          entry.webp,
          (img) => {
            const decoded = this.decodeImageToPixels(img, entry.w, entry.h);
            if (decoded) {
              pack![entry.slot] = decoded;
              this.notifyBiomeListeners(biomeId);
            }
          },
          entry.fallback,
        );
      }
    }
    return pack;
  }

  preloadMatchAssets(biomeId: BiomeId): void {
    if (typeof Image === 'undefined') return;
    this.getBiomeTextures(biomeId);

    const crates: CrateSpriteId[] = [
      'medkit',
      'ammo',
      'berry',
      'mine_idle',
      'mine_triggered',
      'parachute',
    ];
    for (const c of crates) this.getCrate(c);

    const items: ActiveHeldItemId[] = [
      'focus_sash',
      'leftovers',
      'heavy_boots',
      'air_balloon',
      'life_orb',
      'assault_vest',
      'choice_scarf',
      'rocky_helmet',
    ];
    for (const item of items) this.getHeldItem(item);

    const fxList: FxSpriteId[] = [
      'explosion_puff',
      'star_bounce',
      'splash_water',
      'splash_lava',
      'teleport_spark',
      'smoke_puff',
    ];
    for (const fx of fxList) this.getFx(fx);

    const coreWeapons: WeaponId[] = [
      'flamethrower',
      'hydro_pump',
      'seed_bomb',
      'sludge_bomb',
      'shadow_ball',
      'draco_meteor',
      'thunder',
      'rolling_voltorb',
      'iron_tail',
      'dig',
      'vine_whip',
      'teleport',
      'rain_dance',
      'sunny_day',
      'rock_girder',
      'hyper_beam',
      'super_pokeball',
    ];
    for (const w of coreWeapons) {
      this.getHeldWeapon(w);
      if (hasProjectileSprite(w)) {
        this.getProjectile(w);
      }
    }
  }

  subscribe(listener: AssetLoadListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeBiome(listener: BiomeLoadListener): () => void {
    this.biomeListeners.add(listener);
    return () => {
      this.biomeListeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const cb of this.listeners) cb();
  }

  private notifyBiomeListeners(biomeId: BiomeId): void {
    for (const cb of this.biomeListeners) cb(biomeId);
  }
}

export const assetLoader = new AssetLoaderImpl();
