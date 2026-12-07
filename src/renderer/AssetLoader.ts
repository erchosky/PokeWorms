import { BiomeId } from '../data/biomes';
import { HeldItemId } from '../data/heldItems';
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
};

/**
 * World-space scale for terrain tiles (256x256 fits L2 cache & matches 44px worm proportions:
 * stone bricks ~21px tall, earth strata ~36px, magma clusters ~64px, crust overhang ~28px).
 */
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
  return getPublicAssetUrl(`sprites/weapons/icons/${weaponId}.png`);
}

export function getHeldItemIconUrl(itemId: ActiveHeldItemId): string {
  return getPublicAssetUrl(`sprites/items/${itemId}.png`);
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
 * Unified lazy asset loader with automatic Canvas fallback:
 * - Downloads sprites & biome terrain textures on demand (never stalls initial boot!)
 * - Decodes terrain textures into compact CPU pixel buffers once per biome for pixel-accurate
 *   destructible TerrainVisuals shading & falling chunks.
 * - Headless/SSR/Vitest safe (no-ops cleanly when Image/document are unavailable).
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

  private requestImage(key: string, relPath: string, onLoaded?: (img: HTMLImageElement) => void): HTMLImageElement | null {
    const existing = this.images.get(key);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    if (typeof Image === 'undefined' || this.loading.has(key) || this.failed.has(key)) {
      return null;
    }
    this.loading.add(key);
    this.loadImageWithRetry(key, relPath, onLoaded);
    return null;
  }

  private loadImageWithRetry(
    key: string,
    relPath: string,
    onLoaded?: (img: HTMLImageElement) => void,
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
      if (count <= 2 && typeof window !== 'undefined') {
        window.setTimeout(() => this.loadImageWithRetry(key, relPath, onLoaded), 700 * count);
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
    return this.requestImage(`weapon_held:${weaponId}`, `sprites/weapons/held/${weaponId}.png`);
  }

  getProjectile(weaponId: ProjectileSpriteId): HTMLImageElement | null {
    return this.requestImage(`projectile:${weaponId}`, `sprites/projectiles/${weaponId}.png`);
  }

  getCrate(crateId: CrateSpriteId): HTMLImageElement | null {
    return this.requestImage(`crate:${crateId}`, `sprites/crates/${crateId}.png`);
  }

  getHeldItem(itemId: ActiveHeldItemId): HTMLImageElement | null {
    return this.requestImage(`item:${itemId}`, `sprites/items/${itemId}.png`);
  }

  /**
   * Returns currently decoded textures for a biome (triggering lazy load on first request).
   * Any texture not yet decoded is `null` so TerrainVisuals falls back cleanly per-material
   * until decoding finishes and triggers a seamless repaint.
   */
  getBiomeTextures(biomeId: BiomeId): BiomeTexturePack {
    let pack = this.biomePacks.get(biomeId);
    if (!pack) {
      pack = { soil: null, rock: null, soft: null, hard: null, crust: null };
      this.biomePacks.set(biomeId, pack);
    }
    if (!this.biomeRequested.has(biomeId) && typeof Image !== 'undefined') {
      this.biomeRequested.add(biomeId);
      const prefix = BIOME_PREFIX[biomeId];
      const slots: Array<{
        slot: keyof BiomeTexturePack;
        path: string;
        w: number;
        h: number;
      }> = [
        { slot: 'soil', path: `sprites/terrain/${prefix}_soil.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'rock', path: `sprites/terrain/${prefix}_rock.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'soft', path: `sprites/terrain/${prefix}_soft.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'hard', path: `sprites/terrain/${prefix}_hard.jpg`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'crust', path: `sprites/terrain/${prefix}_crust.png`, w: TERRAIN_CRUST_WIDTH, h: TERRAIN_CRUST_HEIGHT },
      ];

      for (const entry of slots) {
        const key = `terrain:${biomeId}:${entry.slot}`;
        this.requestImage(key, entry.path, (img) => {
          const decoded = this.decodeImageToPixels(img, entry.w, entry.h);
          if (decoded) {
            pack![entry.slot] = decoded;
            this.notifyBiomeListeners(biomeId);
          }
        });
      }
    }
    return pack;
  }

  /**
   * Preloads all combat essentials for a match: active biome terrain textures,
   * all 6 crate/mine/parachute sprites, all 4 held items, and starter weapons.
   */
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
    ];
    for (const item of items) this.getHeldItem(item);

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
