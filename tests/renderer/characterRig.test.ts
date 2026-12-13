import { describe, expect, it } from 'vitest';
import { getSkinById, POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { characterMotion, faces, halveSprite } from '../../src/renderer/characterRig';
import { computeProceduralPose } from '../../src/renderer/wormAnimation';
import type { WormDrawOptions } from '../../src/renderer/WormRenderer';

const idle: WormDrawOptions = {
  skinId: 'pikaworm', animState: 'idle', x: 0, y: 0, facing: 1, aimAngle: 0,
  walkCycle: 0, slopeAngle: 0, hp: 100, maxHp: 100, isCharging: false,
  airSpinAngle: 0, time: 0, grounded: true,
};

describe('Character animation', () => {
  it('anchors every face inside its drawing and keeps still portraits awake', () => {
    for (const skin of POKEMON_SKINS) {
      for (const eye of faces[skin.id]) {
        if (!eye) continue;
        const [x, y, rx, ry] = eye;
        expect(Math.min(x - rx, y - ry)).toBeGreaterThan(0);
        expect(Math.max(x + rx, y + ry)).toBeLessThan(200);
      }
      const opts = { ...idle, skinId: skin.id };
      expect(characterMotion(skin, opts, 0).lids).toBe(0);
      expect(characterMotion(skin, opts, 1).lids).toBe(1);
      expect(characterMotion(skin, { ...opts, hurtTimer: .35 }, 0).lids).toBe(1);
    }
  });

  it('gives identical teammates distinct, repeatable rhythms', () => {
    const sample = (wormId: string) => characterMotion(getSkinById(idle.skinId), { ...idle, wormId, time: 2 }, 0);
    expect(sample('worm_1')).toEqual(sample('worm_1'));
    expect(Math.abs(sample('worm_1').phase - sample('worm_2').phase)).toBeGreaterThan(.2);
  });

  it('eases into and out of a stride independently of frame rate', () => {
    function run(wormId: string, frames: number) {
      const pose = (time: number, walking: boolean) => computeProceduralPose({
        ...idle, wormId, time, animState: walking ? 'walk' : 'idle',
      }).stride!;
      expect(pose(0, false)).toBe(0);
      for (let i = 1; i < frames; i++) pose(.1 * i / frames, true);
      const walking = pose(.1, true);
      const stopping = pose(.12, false);
      expect(stopping).toBeGreaterThan(0);
      expect(stopping).toBeLessThan(walking);
      expect(pose(.5, false)).toBe(0);
      return walking;
    }
    expect(run('stride30', 3)).toBeCloseTo(run('stride60', 6));
  });

  it('stretches on a controlled leap and scales the landing effect with impact', () => {
    const airborne = { ...idle, animState: 'flying', grounded: false, vy: -300, wormId: 'leap' } as const;
    expect(computeProceduralPose(airborne).scaleY).toBeGreaterThan(1);
    expect(computeProceduralPose({ ...airborne, tumbling: true }).scaleY).toBe(1);
    const impact = (vy: number) => {
      computeProceduralPose({ ...airborne, vy, time: .4 });
      return computeProceduralPose({ ...idle, wormId: 'leap', time: .42 }).landing!.strength;
    };
    expect(impact(380)).toBeGreaterThan(impact(80));
    expect(computeProceduralPose({ ...idle, wormId: 'leap', time: .8 }).landing).toBeUndefined();
  });

  it('rotates a backward leap once around the body, even after a forward start', () => {
    const air = { ...idle, wormId: 'flip', grounded: false, animState: 'flying' } as const;
    expect(computeProceduralPose({ ...air, vx: 158, vy: -275 }).flip).toBeUndefined();
    const jump = (time: number, vy: number) => computeProceduralPose({ ...air, time, vx: -75, vy }).flip;
    expect(jump(.1, -370)).toBeCloseTo(0);
    expect(jump(.6, -92.5)).toBeCloseTo(-Math.PI);
    expect(jump(1.2, 200)).toBeCloseTo(-2 * Math.PI);
    expect(computeProceduralPose({ ...idle, wormId: 'flip', time: 1.3 }).flip).toBeUndefined();
  });
});

it('scales the release impulse with charge and settles without recoil after an interruption', () => {
  const shot = (wormId: string, chargeRatio: number, hurtTimer = 0) => {
    const opts = { ...idle, wormId, isActive: true };
    computeProceduralPose({ ...opts, isCharging: true, chargeRatio, time: 1 });
    const kick = computeProceduralPose({ ...opts, time: 1.02, hurtTimer });
    expect(computeProceduralPose({ ...opts, time: 1.4 }).recoil).toBe(0);
    return kick.recoil!;
  };
  expect(shot('full', 1)).toBeGreaterThan(shot('tap', .1));
  expect(shot('interrupted', 1, .2)).toBe(0);
});

describe('Character rig resolution levels', () => {
  it('halves a sprite in premultiplied space without darkening antialiased edges', () => {
    // 2 x 2 block: one opaque yellow texel, three transparent black ones
    const src = new Uint8ClampedArray([
      255, 220, 40, 255, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const out = halveSprite(src, 2);
    expect(Array.from(out)).toEqual([255, 220, 40, 64]);
  });

  it('averages colour by coverage and keeps fully transparent blocks empty', () => {
    const src = new Uint8ClampedArray(4 * 4 * 4);
    // top-left block: red at full alpha and blue at a third of it
    src.set([255, 0, 0, 255], 0);
    src.set([0, 0, 255, 85], 4);
    const out = halveSprite(src, 4);
    expect(out.length).toBe(2 * 2 * 4);
    expect(out[0]).toBe(191);
    expect(out[2]).toBe(64);
    expect(out[3]).toBe(85);
    expect(Array.from(out.subarray(4))).toEqual(new Array(12).fill(0));
  });
});
