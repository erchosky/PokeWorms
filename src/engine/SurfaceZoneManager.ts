import { BiomeId } from '../data/biomes';
import { ElementType } from '../data/typeChart';
import { WeaponId } from '../data/weapons';
import { WeatherId } from '../data/weather';
import { TerrainMask } from './TerrainMask';
import {
  SurfaceZoneEntity,
  SurfaceZoneKind,
  WORLD_WIDTH,
  WormEntity,
} from './types';

export const MAX_SURFACE_ZONES = 18;

export interface ComboTriggerResult {
  name: string;
  description: string;
  x: number;
  y: number;
  color: string;
  bonusBlast?: {
    x: number;
    y: number;
    radius: number;
    damage: number;
    knockback: number;
    attackType: ElementType;
  };
  shockWormIds?: string[];
  healWormIds?: { wormId: string; amount: number }[];
}

export class SurfaceZoneManager {
  zones: SurfaceZoneEntity[] = [];
  private nextId = 1;

  clear(): void {
    this.zones = [];
    this.nextId = 1;
  }

  getNextId(): number {
    return this.nextId;
  }

  setNextId(id: number): void {
    if (Number.isFinite(id) && id >= 1) {
      this.nextId = Math.floor(id);
    }
  }

  /**
   * Drops ground-bound zones (fire, ice, water, toxic, bush, cursed) onto new terrain
   * when an explosion destroys the floor beneath them, or removes them if over water/void!
   */
  pruneUnsupportedZones(terrain: TerrainMask, waterLevel: number): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (z.kind === 'smoke' || z.kind === 'steam' || z.kind === 'psychic') continue;
      if (
        terrain.isSolid(z.x, z.y + 6) ||
        terrain.isSolid(z.x - 10, z.y + 6) ||
        terrain.isSolid(z.x + 10, z.y + 6)
      ) {
        continue;
      }
      const nextGround = terrain.findSurfaceY(z.x, z.y + 2, waterLevel - 6);
      if (nextGround !== null && nextGround - z.y <= 220) {
        z.y = nextGround - 2;
      } else {
        this.zones.splice(i, 1);
      }
    }
  }

  addZone(zone: Omit<SurfaceZoneEntity, 'id'>): SurfaceZoneEntity {
    // Merge if same kind very close
    const existing = this.zones.find(
      (z) => z.kind === zone.kind && Math.hypot(z.x - zone.x, z.y - zone.y) < Math.max(26, zone.radius * 0.55),
    );
    if (existing) {
      existing.turnsRemaining = Math.max(existing.turnsRemaining, zone.turnsRemaining);
      existing.radius = Math.min(92, Math.max(existing.radius, zone.radius));
      if (zone.grown !== undefined) existing.grown = zone.grown;
      return existing;
    }

    const created: SurfaceZoneEntity = {
      ...zone,
      id: `sz_${this.nextId++}`,
    };
    this.zones.push(created);
    if (this.zones.length > MAX_SURFACE_ZONES) {
      this.zones.shift();
    }
    return created;
  }

  /**
   * Called whenever an attack explodes or impacts at (cx, cy).
   * Evaluates elemental combos against existing zones/terrain/tombstones and leaves attack footprints.
   */
  handleAttackImpact(params: {
    cx: number;
    cy: number;
    radius: number;
    attackType: ElementType | 'neutral_mine';
    weaponId: WeaponId | 'mine';
    ownerTeamId?: string;
    weather: WeatherId;
    biome: BiomeId;
    worms: readonly WormEntity[];
  }): ComboTriggerResult[] {
    const {
      cx,
      cy,
      radius,
      attackType,
      weaponId,
      ownerTeamId,
      weather,
      biome,
      worms,
    } = params;

    const combos: ComboTriggerResult[] = [];
    if (attackType === 'neutral_mine') return combos;

    const hitRadius = Math.max(46, radius + 24);
    const nearbyZones = this.zones.filter(
      (z) => Math.hypot(z.x - cx, z.y - cy) <= hitRadius + z.radius * 0.7,
    );

    // 1. FUEGO + LODO (toxic) -> Gas Explosivo!
    if (attackType === 'fire') {
      const toxic = nearbyZones.find((z) => z.kind === 'toxic');
      if (toxic) {
        this.removeZone(toxic.id);
        this.addZone({
          kind: 'smoke',
          x: toxic.x,
          y: toxic.y,
          radius: 68,
          turnsRemaining: 2,
          ownerTeamId,
        });
        combos.push({
          name: '💥 GAS EXPLOSIVO',
          description: 'Fuego + Lodo detona una nube tóxica',
          x: toxic.x,
          y: toxic.y,
          color: '#A855F7',
          bonusBlast: {
            x: toxic.x,
            y: toxic.y,
            radius: 78,
            damage: 24,
            knockback: 1.35,
            attackType: 'fire',
          },
        });
      }

      // 2. FUEGO + AGUA -> Vapor!
      const water = nearbyZones.find((z) => z.kind === 'water' || z.kind === 'ice');
      if (water) {
        this.removeZone(water.id);
        this.addZone({
          kind: 'steam',
          x: water.x,
          y: water.y,
          radius: 72,
          turnsRemaining: 2,
          ownerTeamId,
        });
        combos.push({
          name: '☁️ VAPOR ARDIENTE',
          description: 'Fuego + Agua crea vapor que tapa visión y quema',
          x: water.x,
          y: water.y,
          color: '#E2E8F0',
        });
      }

      // 3. FUEGO + HIERBA (bush or kanto_meadow) -> Incendio que se propaga!
      const bush = nearbyZones.find((z) => z.kind === 'bush');
      if (bush) {
        this.removeZone(bush.id);
        this.addZone({
          kind: 'fire',
          x: bush.x,
          y: bush.y,
          radius: 56,
          turnsRemaining: 3,
          ownerTeamId,
          spreadStage: 0,
        });
        combos.push({
          name: '🔥 INCENDIO FORESTAL',
          description: 'Fuego + Hierba enciende un fuego que avanza cada turno',
          x: bush.x,
          y: bush.y,
          color: '#F97316',
        });
      } else if (weather !== 'rain') {
        // Regular fire footprint (stronger spread on kanto_meadow)
        this.addZone({
          kind: 'fire',
          x: cx,
          y: cy,
          radius: biome === 'kanto_meadow' ? 46 : 38,
          turnsRemaining: biome === 'kanto_meadow' ? 3 : 2,
          ownerTeamId,
          spreadStage: biome === 'kanto_meadow' ? 0 : 1,
        });
      }
    }

    // 4. AGUA + FUEGO -> Vapor; AGUA + PLANTA -> Crecimiento; AGUA + ROCA -> Barro
    if (attackType === 'water') {
      const fire = nearbyZones.find((z) => z.kind === 'fire');
      if (fire) {
        this.removeZone(fire.id);
        this.addZone({
          kind: 'steam',
          x: fire.x,
          y: fire.y,
          radius: 72,
          turnsRemaining: 2,
          ownerTeamId,
        });
        combos.push({
          name: '☁️ VAPOR ARDIENTE',
          description: 'Agua + Fuego genera nube de vapor',
          x: fire.x,
          y: fire.y,
          color: '#BAE6FD',
        });
      }

      const bush = nearbyZones.find((z) => z.kind === 'bush');
      if (bush) {
        bush.radius = Math.min(84, bush.radius + 18);
        bush.grown = true;
        bush.turnsRemaining = Math.max(bush.turnsRemaining, 4);
        const healWormIds = worms
          .filter((w) => w.alive && w.type === 'grass' && Math.hypot(w.x - bush.x, w.y - bush.y) <= bush.radius + 35)
          .map((w) => ({ wormId: w.id, amount: 10 }));
        combos.push({
          name: '🌱 CRECIMIENTO ACELERADO',
          description: 'Agua + Planta expande la cobertura vegetal',
          x: bush.x,
          y: bush.y,
          color: '#22C55E',
          healWormIds,
        });
      }

      // Agua + Roca (near a rock-type worm or volcano/cavern rock) -> Barro
      const nearRockWorm = worms.some(
        (w) => w.alive && w.type === 'rock' && Math.hypot(w.x - cx, w.y - cy) <= hitRadius + 30,
      );
      if (nearRockWorm || biome === 'cinnabar_volcano') {
        this.addZone({
          kind: 'mud',
          x: cx,
          y: cy,
          radius: 54,
          turnsRemaining: 3,
          ownerTeamId,
        });
        combos.push({
          name: '🟤 BARRO PEGAJOSO',
          description: 'Agua + Roca vuelve el terreno lento y pegajoso',
          x: cx,
          y: cy,
          color: '#92400E',
        });
      } else {
        this.addZone({
          kind: weather === 'hail' ? 'ice' : 'water',
          x: cx,
          y: cy,
          radius: 56,
          turnsRemaining: 3,
          ownerTeamId,
        });
      }
    }

    // 5. ELÉCTRICO + AGUA -> Electrocución en todo el charco!
    // 6. ELÉCTRICO + ROCA/LÁPIDA -> Descarga Conductora!
    if (attackType === 'electric') {
      const waterZones = nearbyZones.filter((z) => z.kind === 'water' || z.kind === 'ice');
      if (waterZones.length > 0) {
        const shockSet = new Set<string>();
        for (const wz of waterZones) {
          for (const w of worms) {
            if (!w.alive) continue;
            if (Math.hypot(w.x - wz.x, w.y - wz.y) <= wz.radius + 32) {
              shockSet.add(w.id);
            }
          }
        }
        combos.push({
          name: '⚡ ELECTROCUCIÓN',
          description: 'Eléctrico + Agua electrifica todo el charco',
          x: waterZones[0].x,
          y: waterZones[0].y,
          color: '#FACC15',
          shockWormIds: [...shockSet],
        });
      }

      const nearTombstone = worms.find(
        (w) =>
          !w.alive &&
          w.tombstoneX !== undefined &&
          w.tombstoneY !== undefined &&
          Math.hypot(w.tombstoneX - cx, w.tombstoneY - cy) <= hitRadius + 40,
      );
      if (nearTombstone && nearTombstone.tombstoneX !== undefined && nearTombstone.tombstoneY !== undefined) {
        const tx = nearTombstone.tombstoneX;
        const ty = nearTombstone.tombstoneY;
        const arcTargets = worms
          .filter((w) => w.alive && Math.hypot(w.x - tx, w.y - ty) <= 135)
          .map((w) => w.id);
        if (arcTargets.length > 0) {
          combos.push({
            name: '⚡ DESCARGA CONDUCTORA',
            description: 'La electricidad recorre la estructura y salta a enemigos cercanos',
            x: tx,
            y: ty,
            color: '#FDE047',
            shockWormIds: arcTargets,
          });
        }
      }
    }

    // Attack footprints by weaponId
    if (weaponId === 'sludge_bomb') {
      this.addZone({
        kind: 'toxic',
        x: cx,
        y: cy,
        radius: 52,
        turnsRemaining: 3,
        ownerTeamId,
      });
    } else if (weaponId === 'seed_bomb') {
      this.addZone({
        kind: 'bush',
        x: cx,
        y: cy,
        radius: 44,
        turnsRemaining: 4,
        ownerTeamId,
        grown: false, // Grows into leafy cover next turn!
      });
    } else if (weaponId === 'shadow_ball' || weaponId === 'super_pokeball' || attackType === 'psychic') {
      this.addZone({
        kind: 'psychic',
        x: cx,
        y: cy,
        radius: 68,
        turnsRemaining: 3,
        ownerTeamId,
      });
    }

    return combos;
  }

  /**
   * Spawns a cursed zone where a worm died (boosts Ghost attacks!).
   */
  spawnCursedZone(x: number, y: number): void {
    this.addZone({
      kind: 'cursed',
      x,
      y,
      radius: 62,
      turnsRemaining: 5,
    });
  }

  /**
   * Advances all zones once per turn/round: fire propagation, bush growth, hail freezing, rain extinguishing.
   */
  advanceTurn(params: {
    weather: WeatherId;
    terrain: TerrainMask;
    waterLevel: number;
  }): { propagatedFireX?: number; propagatedFireY?: number } {
    const { weather, terrain, waterLevel } = params;
    const toAdd: Omit<SurfaceZoneEntity, 'id'>[] = [];
    const surviving: SurfaceZoneEntity[] = [];
    let propagatedFireX: number | undefined;
    let propagatedFireY: number | undefined;

    for (const z of this.zones) {
      // Rain extinguishes fire quickly into smoke
      if (weather === 'rain' && z.kind === 'fire') {
        toAdd.push({
          kind: 'smoke',
          x: z.x,
          y: z.y,
          radius: z.radius + 8,
          turnsRemaining: 1,
          ownerTeamId: z.ownerTeamId,
        });
        continue;
      }

      // Hail freezes water puddles into slippery ice!
      if (weather === 'hail' && z.kind === 'water') {
        z.kind = 'ice';
      }

      // Seed bomb bushes sprout on the next turn
      if (z.kind === 'bush' && !z.grown) {
        z.grown = true;
        z.radius = Math.min(62, z.radius + 12);
      }

      // Fire propagates along nearby terrain if spreadStage < 2
      if (z.kind === 'fire' && (z.spreadStage ?? 0) < 2 && weather !== 'rain') {
        const dir = (z.spreadStage ?? 0) % 2 === 0 ? 1 : -1;
        const nx = Math.max(40, Math.min(WORLD_WIDTH - 40, z.x + dir * 48));
        const sy = terrain.findSurfaceY(nx, Math.max(20, z.y - 80), waterLevel - 10);
        if (sy !== null && sy < waterLevel - 12) {
          toAdd.push({
            kind: 'fire',
            x: nx,
            y: sy,
            radius: Math.max(32, z.radius - 4),
            turnsRemaining: 2,
            ownerTeamId: z.ownerTeamId,
            spreadStage: (z.spreadStage ?? 0) + 1,
          });
          propagatedFireX = nx;
          propagatedFireY = sy;
        }
        z.spreadStage = 2; // Spread once per fire patch
      }

      z.turnsRemaining -= 1;
      if (z.turnsRemaining > 0) {
        surviving.push(z);
      } else if (z.kind === 'fire') {
        // Burnt area releases obscuring smoke for 1-2 turns
        toAdd.push({
          kind: 'smoke',
          x: z.x,
          y: z.y,
          radius: z.radius + 10,
          turnsRemaining: 2,
          ownerTeamId: z.ownerTeamId,
        });
      }
    }

    this.zones = surviving;
    for (const item of toAdd) {
      this.addZone(item);
    }

    return { propagatedFireX, propagatedFireY };
  }

  removeZone(id: string): void {
    this.zones = this.zones.filter((z) => z.id !== id);
  }

  getZonesAt(x: number, y: number, pad: number = 0): SurfaceZoneEntity[] {
    return this.zones.filter((z) => Math.hypot(z.x - x, z.y - y) <= z.radius + pad);
  }

  getWalkSpeedModifier(x: number, y: number): number {
    let mod = 1.0;
    for (const z of this.zones) {
      if (Math.hypot(z.x - x, z.y - y) <= z.radius + 10) {
        if (z.kind === 'mud') mod = Math.min(mod, 0.55);
        else if (z.kind === 'toxic') mod = Math.min(mod, 0.68);
      }
    }
    return mod;
  }

  isOnIce(x: number, y: number): boolean {
    return this.zones.some(
      (z) => z.kind === 'ice' && Math.hypot(z.x - x, z.y - y) <= z.radius + 12,
    );
  }

  isInPsychicField(x: number, y: number): SurfaceZoneEntity | null {
    return (
      this.zones.find(
        (z) => z.kind === 'psychic' && Math.hypot(z.x - x, z.y - y) <= z.radius,
      ) ?? null
    );
  }

  hasBushCover(x: number, y: number): boolean {
    return this.zones.some(
      (z) => z.kind === 'bush' && z.grown && Math.hypot(z.x - x, z.y - y) <= z.radius + 10,
    );
  }

  isInCursedZone(x: number, y: number): boolean {
    return this.zones.some(
      (z) => z.kind === 'cursed' && Math.hypot(z.x - x, z.y - y) <= z.radius + 16,
    );
  }

  isObscuredBySmoke(x: number, y: number): boolean {
    return this.zones.some(
      (z) => (z.kind === 'smoke' || z.kind === 'steam') && Math.hypot(z.x - x, z.y - y) <= z.radius,
    );
  }
}

export const SURFACE_ZONE_META: Record<
  SurfaceZoneKind,
  { label: string; color: string; stroke: string; emoji: string }
> = {
  fire: { label: 'Incendio', color: 'rgba(249, 115, 22, 0.42)', stroke: '#FB923C', emoji: '🔥' },
  smoke: { label: 'Humo', color: 'rgba(71, 85, 105, 0.68)', stroke: '#94A3B8', emoji: '💨' },
  steam: { label: 'Vapor', color: 'rgba(226, 232, 240, 0.64)', stroke: '#F8FAFC', emoji: '☁️' },
  toxic: { label: 'Lodo Tóxico', color: 'rgba(168, 85, 247, 0.40)', stroke: '#C084FC', emoji: '☠️' },
  water: { label: 'Charco', color: 'rgba(56, 189, 248, 0.38)', stroke: '#38BDF8', emoji: '💧' },
  ice: { label: 'Hielo', color: 'rgba(165, 243, 252, 0.50)', stroke: '#67E8F9', emoji: '❄️' },
  bush: { label: 'Arbusto', color: 'rgba(34, 197, 94, 0.36)', stroke: '#4ADE80', emoji: '🌿' },
  psychic: { label: 'Campo Psíquico', color: 'rgba(236, 72, 153, 0.25)', stroke: '#F472B6', emoji: '🔮' },
  mud: { label: 'Barro', color: 'rgba(146, 64, 14, 0.48)', stroke: '#B45309', emoji: '🟤' },
  cursed: { label: 'Zona Maldita', color: 'rgba(88, 28, 135, 0.42)', stroke: '#A855F7', emoji: '👻' },
};
