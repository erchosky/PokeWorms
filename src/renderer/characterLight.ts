import type { BiomeId } from '../data/biomes';
import type { TimeOfDay } from '../engine/types';

type RGB = readonly [number, number, number];
export type CharacterFlash = { x: number; y: number; r: number; life: number; maxLife: number; color: string };

// Display-space tint reflected by the ground, independent of the direct sky light.
export const groundLight: Record<BiomeId, RGB> = {
  kanto_meadow: [.36, .72, .29],
  cinnabar_volcano: [1, .27, .055],
  seafoam_islands: [.45, .85, 1],
  lavender_tower: [.79, .29, 1],
  viridian_ruins: [.19, .93, .57],
  cerulean_caverns: [.08, .74, 1],
};
const skyLight: Record<TimeOfDay, RGB> = {
  day: [1, .94, .78], dawn: [1, .64, .38], night: [.47, .69, 1],
};

export function characterLight(biome: BiomeId, time: TimeOfDay, x: number, y: number,
  facing: number, angle: number, flashes: readonly CharacterFlash[], charge: number) {
  // Convert world light directions into the mirrored, rotated drawing's space (+Y down).
  // Stabilise light during breathing and subpixel changes in the terrain slope.
  const rotation = Math.round(angle * 10) / 10;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const local = (dx: number, dy: number) => [facing * (c * dx + s * dy), c * dy - s * dx];
  let power = 0;
  let flash: CharacterFlash | undefined;
  for (const f of flashes) {
    if (f.life <= 0 || f.maxLife <= 0 || f.r <= 0) continue;
    const falloff = Math.max(0, 1 - Math.hypot(f.x - x, f.y - y) / f.r);
    const strength = falloff * (f.life / f.maxLife);
    if (strength > power) {
      power = strength;
      flash = f;
    }
  }
  const hex = flash ? parseInt(flash.color.slice(1), 16) : 0;
  const direction = flash ? local((flash.x - x) / 22, (flash.y - y) / 22) : [0, 0];
  return {
    sky: skyLight[time], ground: groundLight[biome], up: local(0, -1),
    key: local(time === 'dawn' ? -.95 : -.56, time === 'dawn' ? -.48 : -.84),
    energy: Math.round(Math.max(0, Math.min(1, charge)) * 12) / 12,
    direction, power: Math.round(Math.min(1, power) * 12) / 12, flash: [hex >> 16, (hex >> 8) & 255, hex & 255].map(channel => channel / 255),
  };
}
export type CharacterLight = ReturnType<typeof characterLight>;

/** Bucket tiny variations during a flash to avoid synchronous GPU transfers on every tick. */
export function sameLighting(a: CharacterLight | undefined, b: CharacterLight | undefined) {
  if (!a || !b) return a === b;
  if (a.sky !== b.sky || a.ground !== b.ground || a.energy !== b.energy || a.power !== b.power
    || a.key[0] !== b.key[0] || a.key[1] !== b.key[1] || a.up[0] !== b.up[0]) return false;
  return !a.power || (a.flash[0] === b.flash[0] && a.flash[1] === b.flash[1] && a.flash[2] === b.flash[2]
    && Math.abs(a.direction[0] - b.direction[0]) < .2 && Math.abs(a.direction[1] - b.direction[1]) < .2);
}

export interface CharacterPass {
  /**
   * Light and deform `sprite` into `out` on the GPU. `points` is the rig lattice
   * (source coordinates on the 200 px reference square, `cells` + 3 per row).
   * False when the pass is unavailable: the caller then resamples on the CPU. 'later' while
   * the sprite's maps are still baking.
   */
  draw(sprite: HTMLCanvasElement, pixels: Uint8ClampedArray, light: CharacterLight,
    points: Float32Array, cells: number, out: CanvasRenderingContext2D): boolean | 'later';
  /**
   * True when `sprite` is ready to draw. Otherwise its maps start baking off the main thread
   * (`draw` answers 'later' meanwhile) and the caller keeps its current picture.
   */
  ready(sprite: HTMLCanvasElement, pixels: Uint8ClampedArray): boolean;
}
