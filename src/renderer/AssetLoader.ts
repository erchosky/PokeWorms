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

export type BackgroundLayerId = 'sky' | 'hills_far' | 'hills_mid';

export type WormFxSpriteId = 'tombstone' | 'status_burn';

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
const WEAPONS_WITHOUT_SPRITES = new Set<WeaponId>(['protect', 'heal_pulse']);

/** Parallax background layers currently shipped on disk (avoids speculative 404s for pending biomes). */
const AVAILABLE_BG_LAYERS: Partial<Record<BiomeId, ReadonlySet<BackgroundLayerId>>> = {
  kanto_meadow: new Set<BackgroundLayerId>(['sky', 'hills_far', 'hills_mid']),
  cinnabar_volcano: new Set<BackgroundLayerId>(['sky']),
  lavender_tower: new Set<BackgroundLayerId>(['sky', 'hills_mid']),
  cerulean_caverns: new Set<BackgroundLayerId>(['hills_far']),
};

const AVAILABLE_WORM_FX = new Set<WormFxSpriteId>(['tombstone', 'status_burn']);

const TERRAIN_TILE_SIZE = 256;
const TERRAIN_CRUST_WIDTH = 512;
const TERRAIN_CRUST_HEIGHT = 34;

export function getPublicAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  const clean = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${normalized}${clean}`;
}

export function getWeaponIconUrl(weaponId: WeaponId): string | null {
  if (WEAPONS_WITHOUT_SPRITES.has(weaponId)) return null;
  const ext = SVG_WEAPONS.has(weaponId) ? 'svg' : 'webp';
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

  private biomePacksByPrefix = new Map<string, BiomeTexturePack>();
  private biomeRequestedPrefixes = new Set<string>();
  private preloadedCoreMatchAssets = false;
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
    void fallbackRelPath; // PNG twins were removed: retries re-request the same WebP (cache-busted)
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
        const basePath = relPath.split('?')[0];
        window.setTimeout(
          () => this.loadImageWithRetry(key, `${basePath}?r=${count}`, onLoaded),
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
    if (WEAPONS_WITHOUT_SPRITES.has(weaponId)) return null;
    if (SVG_WEAPONS.has(weaponId)) {
      return this.requestImage(`weapon_held:${weaponId}`, `sprites/weapons/held/${weaponId}.svg`);
    }
    return this.requestImage(
      `weapon_held:${weaponId}`,
      `sprites/weapons/held/${weaponId}.webp`,
      undefined,
      `sprites/weapons/held/${weaponId}.png`,
    );
  }

  getProjectile(weaponId: ProjectileSpriteId): HTMLImageElement | null {
    return this.requestImage(
      `projectile:${weaponId}`,
      `sprites/projectiles/${weaponId}.webp`,
      undefined,
      `sprites/projectiles/${weaponId}.png`,
    );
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

  getFluidFrame(kind: 'water' | 'acid', frame: 0 | 1): HTMLImageElement | null {
    const idx = frame === 0 ? 1 : 2;
    return this.requestImage(
      `fluid:${kind}:${idx}`,
      `sprites/terrain/fluid_${kind}_${idx}.webp`,
      undefined,
      `sprites/terrain/fluid_${kind}_${idx}.png`,
    );
  }

  getBiomeBackgroundLayer(biomeId: BiomeId, layer: BackgroundLayerId): HTMLImageElement | null {
    if (!AVAILABLE_BG_LAYERS[biomeId]?.has(layer)) return null;
    return this.requestImage(
      `bg:${biomeId}:${layer}`,
      `sprites/backgrounds/${biomeId}/${layer}.webp`,
    );
  }

  getWormFx(fxId: WormFxSpriteId): HTMLImageElement | null {
    if (!AVAILABLE_WORM_FX.has(fxId)) return null;
    return this.requestImage(
      `worm_fx:${fxId}`,
      `sprites/worms_fx/${fxId}.webp`,
    );
  }

  getLoadProgress(): { loaded: number; total: number; ratio: number } {
    const loaded = this.images.size;
    const pending = this.loading.size;
    const total = Math.max(1, loaded + pending);
    return { loaded, total, ratio: Math.min(1, loaded / total) };
  }

  getBiomeTextures(biomeId: BiomeId): BiomeTexturePack {
    // Share decoded texture packs by canonical prefix (viridian_ruins shares kanto, cerulean_caverns shares seafoam!)
    const prefix = BIOME_PREFIX[biomeId] ?? 'kanto';
    let pack = this.biomePacksByPrefix.get(prefix);
    if (!pack) {
      pack = { soil: null, rock: null, soft: null, hard: null, crust: null };
      this.biomePacksByPrefix.set(prefix, pack);
    }
    if (!this.biomeRequestedPrefixes.has(prefix) && typeof Image !== 'undefined') {
      this.biomeRequestedPrefixes.add(prefix);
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
        const key = `terrain:${prefix}:${entry.slot}`;
        this.requestImage(
          key,
          entry.webp,
          (img) => {
            const decoded = this.decodeImageToPixels(img, entry.w, entry.h);
            if (decoded) {
              pack![entry.slot] = decoded;
              // Notify for every biome sharing this prefix
              for (const [bId, bPref] of Object.entries(BIOME_PREFIX)) {
                if (bPref === prefix) {
                  this.notifyBiomeListeners(bId as BiomeId);
                }
              }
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
    // Prioritize active biome terrain textures & parallax backgrounds FIRST!
    this.getBiomeTextures(biomeId);
    this.getBiomeBackgroundLayer(biomeId, 'sky');
    this.getBiomeBackgroundLayer(biomeId, 'hills_far');
    this.getBiomeBackgroundLayer(biomeId, 'hills_mid');
    const fluidKind = biomeId === 'lavender_tower' ? 'acid' : 'water';
    this.getFluidFrame(fluidKind, 0);
    this.getFluidFrame(fluidKind, 1);
    if (this.preloadedCoreMatchAssets) return;
    this.preloadedCoreMatchAssets = true;

    const loadSecondary = () => {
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
      this.getWormFx('tombstone');
      this.getWormFx('status_burn');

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
    };

    if (typeof window !== 'undefined') {
      window.setTimeout(loadSecondary, 140);
    } else {
      loadSecondary();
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
    if (this.listeners.size === 0) return;
    for (const cb of this.listeners) cb();
  }

  private notifyBiomeListeners(biomeId: BiomeId): void {
    if (this.biomeListeners.size === 0) return;
    for (const cb of this.biomeListeners) cb(biomeId);
  }
}

export const assetLoader = new AssetLoaderImpl();
