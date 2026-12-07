import { HELD_ITEMS, HeldItemId } from '../data/heldItems';
import { CRATE_REWARD_WEAPONS, getWeaponById, RARE_CRATE_WEAPONS, WeaponId } from '../data/weapons';
import { WeatherId } from '../data/weather';
import { PRNG } from './PRNG';
import { TerrainMask } from './TerrainMask';
import { CrateEntity, CrateKind, TeamState, WORLD_WIDTH, WormEntity } from './types';

export interface CratePickupCallbacks {
  emitFloatingText: (x: number, y: number, text: string, color: string, scale?: number) => void;
  pushLog: (msg: string) => void;
  triggerTrapBlast: (x: number, y: number, victim: WormEntity) => void;
  triggerWeatherShift: (weather: WeatherId, x: number, y: number) => void;
}

const COLLECTIBLE_HELD_ITEMS: readonly HeldItemId[] = [
  'focus_sash',
  'leftovers',
  'heavy_boots',
  'air_balloon',
  'life_orb',
  'assault_vest',
  'choice_scarf',
  'rocky_helmet',
];

const WEATHER_CRATE_POOL: readonly WeatherId[] = [
  'rain',
  'sun',
  'hail',
  'sandstorm',
  'gale',
  'fog',
];

/**
 * Modular crate spawning & 8-type pickup resolver extracted from GameEngine:
 * supports medkit, ammo, berry, mine, rare_weapon, trap, weather, and held_item crates.
 */
export class CrateManager {
  static pickDropKind(rng: PRNG, allowMines: boolean = true): CrateKind {
    const roll = rng.next();
    if (roll < 0.24) return 'medkit';
    if (roll < 0.44) return 'ammo';
    if (roll < 0.56) return 'berry';
    if (roll < 0.68) return 'rare_weapon';
    if (roll < 0.78) return 'held_item';
    if (roll < 0.86) return 'weather';
    if (roll < 0.93) return 'trap';
    return allowMines ? 'mine' : 'ammo';
  }

  static createDroppedCrate(params: {
    id: string;
    rng: PRNG;
    terrain: TerrainMask;
    waterLevel: number;
    roundCount: number;
    kind?: CrateKind;
  }): CrateEntity | null {
    const { id, rng, terrain, waterLevel, roundCount } = params;
    let x = rng.range(240, WORLD_WIDTH - 240);
    let spawnY = 48;
    for (let attempt = 0; attempt < 14; attempt++) {
      const candidateX = rng.range(240, WORLD_WIDTH - 240);
      const openY = terrain.findOpenDropY(candidateX, waterLevel - 60);
      if (openY !== null) {
        const surfaceY = terrain.findSurfaceY(candidateX, openY, waterLevel - 35);
        if (surfaceY !== null) {
          x = candidateX;
          spawnY = Math.max(40, openY + 6);
          break;
        }
      }
    }

    const kind = params.kind ?? CrateManager.pickDropKind(rng, true);
    let rewardWeaponId: WeaponId | undefined;
    if (kind === 'ammo') {
      rewardWeaponId = rng.pick(CRATE_REWARD_WEAPONS);
    } else if (kind === 'rare_weapon') {
      rewardWeaponId = rng.pick(RARE_CRATE_WEAPONS);
    }

    return {
      id,
      kind,
      x,
      y: spawnY,
      prevX: x,
      prevY: spawnY,
      vy: 0,
      grounded: false,
      parachute: kind !== 'mine',
      rewardWeaponId,
      mineArmed: kind === 'mine',
      mineTriggered: false,
      mineFuse: 1.5,
      spawnedRound: roundCount,
      alive: true,
      bobPhase: rng.range(0, Math.PI * 2),
    };
  }

  static resolvePickup(
    crate: CrateEntity,
    worm: WormEntity,
    team: TeamState,
    rng: PRNG,
    cb: CratePickupCallbacks,
  ): void {
    if (crate.kind === 'medkit') {
      const heal = Math.min(35, worm.maxHp - worm.hp);
      worm.hp = Math.min(worm.maxHp, worm.hp + 35);
      worm.status.burnTurns = 0;
      worm.status.poisonTurns = 0;
      cb.emitFloatingText(worm.x, worm.y - 26, `+${Math.max(heal, 0)} HP`, '#4ADE80', 1.15);
      cb.pushLog(`${worm.name} recogió un Botiquín (+35 HP y cura estados).`);
      return;
    }

    if (crate.kind === 'berry') {
      worm.hp = Math.min(worm.maxHp, worm.hp + 20);
      worm.stamina = worm.maxStamina;
      worm.evolutionCharge = Math.min(100, worm.evolutionCharge + 25);
      cb.emitFloatingText(worm.x, worm.y - 26, '+20 HP · Baya Zidra', '#F472B6', 1.1);
      cb.pushLog(`${worm.name} comió una Baya Zidra (+20 HP, estamina y +25% Evolución).`);
      return;
    }

    if (crate.kind === 'ammo') {
      const wId = crate.rewardWeaponId ?? rng.pick(CRATE_REWARD_WEAPONS);
      const wDef = getWeaponById(wId);
      if (team.ammo[wId] !== Infinity) {
        team.ammo[wId] = (team.ammo[wId] ?? 0) + 1;
      }
      cb.emitFloatingText(worm.x, worm.y - 26, `+1 ${wDef.name}`, '#FACC15', 1.1);
      cb.pushLog(`${worm.name} encontró munición: +1 ${wDef.name}.`);
      return;
    }

    if (crate.kind === 'rare_weapon') {
      const wId = crate.rewardWeaponId ?? rng.pick(RARE_CRATE_WEAPONS);
      const wDef = getWeaponById(wId);
      if (team.ammo[wId] !== Infinity) {
        team.ammo[wId] = (team.ammo[wId] ?? 0) + 1;
      }
      cb.emitFloatingText(worm.x, worm.y - 28, `★ RARA: +1 ${wDef.name}`, '#E879F9', 1.25);
      cb.pushLog(`🌟 ${worm.name} abrió una Caja Rara y consiguió +1 ${wDef.name}!`);
      return;
    }

    if (crate.kind === 'trap') {
      cb.emitFloatingText(worm.x, worm.y - 28, '💣 ¡CAJA TRAMPA!', '#EF4444', 1.25);
      cb.pushLog(`💥 ¡${worm.name} cayó en una Caja Trampa!`);
      cb.triggerTrapBlast(crate.x, crate.y, worm);
      return;
    }

    if (crate.kind === 'weather') {
      const nextWeather = rng.pick(WEATHER_CRATE_POOL);
      cb.emitFloatingText(worm.x, worm.y - 28, '🌦️ ¡CAJA DE CLIMA!', '#38BDF8', 1.2);
      cb.pushLog(`🌦️ ${worm.name} activó una Caja de Clima!`);
      cb.triggerWeatherShift(nextWeather, crate.x, crate.y);
      return;
    }

    if (crate.kind === 'held_item') {
      // Never overwrite the item the player chose that is still unused: reward HP instead
      if (worm.heldItem && worm.heldItem !== 'none' && !worm.heldItemUsed) {
        const current = HELD_ITEMS.find((h) => h.id === worm.heldItem);
        const heal = Math.min(20, worm.maxHp - worm.hp);
        worm.hp = Math.min(worm.maxHp, worm.hp + 20);
        cb.emitFloatingText(worm.x, worm.y - 28, `🎒 +${Math.max(heal, 0)} HP`, '#4ADE80', 1.15);
        cb.pushLog(
          `🎒 ${worm.name} ya lleva ${current?.name ?? worm.heldItem}: la Caja de Objeto le cura +20 HP.`,
        );
        return;
      }
      const itemId = rng.pick(COLLECTIBLE_HELD_ITEMS);
      const def = HELD_ITEMS.find((h) => h.id === itemId);
      worm.heldItem = itemId;
      worm.heldItemUsed = false;
      cb.emitFloatingText(
        worm.x,
        worm.y - 28,
        `🎒 ${def?.name ?? itemId}`,
        def?.color ?? '#38BDF8',
        1.15,
      );
      cb.pushLog(`🎒 ${worm.name} equipó ${def?.name ?? itemId} de una Caja de Objeto.`);
    }
  }
}
