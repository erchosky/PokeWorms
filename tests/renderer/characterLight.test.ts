import { describe, expect, it } from 'vitest';
import { characterLight, groundLight, sameLighting } from '../../src/renderer/characterLight';
import { characterNormals } from '../../src/renderer/gl/characterNormals';
import { getSkinById } from '../../src/data/pokemonSkins';
import { characterMotion } from '../../src/renderer/characterRig';
import type { WormDrawOptions } from '../../src/renderer/WormRenderer';

describe('Character relief', () => {
  it('rounds a silhouette in both directions without changing its transparency', () => {
    const n = 64;
    const pixels = new Uint8ClampedArray(n * n * 4);
    const at = (x: number, y: number) => (y * n + x) * 4;
    for (let y = 12; y <= 52; y++) {
      for (let x = 12; x <= 52; x++) pixels.set([180, 90, 130, 255], at(x, y));
    }
    pixels[at(11, 12) + 3] = 90;
    const copy = pixels.slice();
    const normals = characterNormals(pixels, n);
    expect(pixels).toEqual(copy);
    expect(normals.filter((_, i) => i % 4 === 3)).toEqual(new Uint8Array(pixels.filter((_, i) => i % 4 === 3)));
    expect(normals[at(12, 32)]).toBeLessThan(80);
    expect(normals[at(52, 32)]).toBeGreaterThan(175);
    expect(normals[at(32, 12) + 1]).toBeLessThan(80);
    expect(normals[at(32, 52) + 1]).toBeGreaterThan(175);
    expect(normals[at(32, 32) + 2]).toBe(255);
  });

  it('tracks the strongest nearby flash, mirrors in sprite space and fades with distance and time', () => {
    const flash = { x: 50, y: 0, r: 100, life: .5, maxLife: 1, color: '#ff8000' };
    const light = (x: number, facing: number, angle = 0) =>
      characterLight('seafoam_islands', 'night', x, 0, facing, angle,
        [flash, { ...flash, x: 0, life: 0, color: '#0000ff' }], 0);
    expect(light(0, 1).power).toBe(.25);
    expect(light(0, 1).flash).toEqual([1, 128 / 255, 0]);
    expect(light(0, 1).direction[0]).toBe(-light(0, -1).direction[0]);
    expect(light(0, 1, Math.PI / 2).direction[1]).toBeLessThan(-2);
    expect(light(200, 1).power).toBe(0);
    expect(flash.life).toBe(.5);
  });

  it('reuses light across poses but invalidates a flash changing colour, position or strength', () => {
    const light = (x: number, life: number, color: string) => characterLight(
      'kanto_meadow', 'day', 0, 0, 1, 0, [{ x, y: 0, r: 100, life, maxLife: 1, color }], .4);
    const original = light(20, .5, '#ffffff');
    expect(sameLighting(original, light(21, .5, '#ffffff'))).toBe(true);
    expect(sameLighting(original, light(-20, .5, '#ffffff'))).toBe(false);
    expect(sameLighting(original, light(20, .5, '#ffaa00'))).toBe(false);
    expect(sameLighting(original, light(20, .2, '#ffffff'))).toBe(false);
  });

  it('separates the six reflected colours from the sky tint', () => {
    expect(new Set(Object.values(groundLight).map(v => v.join())).size).toBe(6);
    const light = (time: 'day' | 'night' | 'dawn') =>
      characterLight('cinnabar_volcano', time, 0, 0, 1, 0, [], 0);
    expect(light('day').ground).toEqual(light('night').ground);
    expect(light('night').sky[2]).toBeGreaterThan(light('dawn').sky[2]);
    expect(light('dawn').key).not.toEqual(light('day').key);
  });

  it('prioritises pain over focus and victory over low health', () => {
    const skin = getSkinById('pikaworm');
    const pose = (overrides: Partial<WormDrawOptions>) => characterMotion(skin, {
      x: 0, y: 0, hp: 100, maxHp: 100, skinId: skin.id, facing: 1, walkCycle: 0,
      slopeAngle: 0, aimAngle: 0, airSpinAngle: 0, isCharging: false, time: 0,
      animState: 'idle', ...overrides,
    }, 0);
    expect(pose({}).expression).toBe('idle');
    expect(pose({ aimedAt: true }).expression).toBe('worry');
    expect(pose({ hp: 15 }).expression).toBe('worry');
    expect(pose({ hp: 15, animState: 'victory' }).expression).toBe('joy');
    expect(pose({ isCharging: true }).expression).toBe('focus');
    expect(pose({ isCharging: true, hurtTimer: .35 }).expression).toBe('hurt');
  });
});
