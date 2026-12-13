import { describe, expect, it } from 'vitest';
import { Physics, WIND_ACCEL_SCALE } from '../../src/engine/Physics';
import { TERRAIN_EARTH, TerrainMask } from '../../src/engine/TerrainMask';
import { FIXED_DT, ProjectileEntity } from '../../src/engine/types';

function makeProjectile(overrides: Partial<ProjectileEntity> = {}): ProjectileEntity {
  return {
    id: 'p1',
    weaponId: 'flamethrower',
    kind: 'standard',
    ownerWormId: 'w1',
    ownerTeamId: 't1',
    type: 'fire',
    x: 100,
    y: 200,
    vx: 300,
    vy: -200,
    radius: 6,
    age: 0,
    fuse: 0,
    restitution: 0,
    affectedByWind: 1.0,
    gravityScale: 1.0,
    baseDamage: 38,
    blastRadius: 46,
    knockback: 1.0,
    destroysTerrain: true,
    stuck: false,
    pierceRemaining: 0,
    inTerrain: false,
    rotation: 0,
    trailTimer: 0,
    alive: true,
    ...overrides,
  };
}

describe('Physics', () => {
  it('sub-steps fast projectiles so they never tunnel through a 3px thin wall', () => {
    const mask = new TerrainMask(600, 400);
    // Vertical 3px thin wall at x = 250..252
    for (let y = 50; y < 350; y++) {
      mask.set(250, y, TERRAIN_EARTH);
      mask.set(251, y, TERRAIN_EARTH);
      mask.set(252, y, TERRAIN_EARTH);
    }

    // Super-fast projectile moving 1500 px/s (25px per 1/60s frame!)
    const proj = makeProjectile({
      x: 235,
      y: 200,
      vx: 1500,
      vy: 0,
      affectedByWind: 0,
      gravityScale: 0,
    });

    const outcome = Physics.stepProjectile(proj, FIXED_DT, 0, 380, mask, []);
    expect(outcome.exploded).toBe(true);
    expect(proj.x).toBeGreaterThanOrEqual(249);
    expect(proj.x).toBeLessThanOrEqual(253);
  });

  it('applies wind acceleration accurately to wind-sensitive projectiles and ignores it on wind-immune grenades', () => {
    const mask = new TerrainMask(1000, 600);
    const wind = 80;

    const bazooka = makeProjectile({
      vx: 200,
      vy: 0,
      affectedByWind: 1.0,
    });
    const grenade = makeProjectile({
      kind: 'grenade',
      vx: 200,
      vy: 0,
      affectedByWind: 0,
      fuse: 3,
      restitution: 0.55,
    });

    Physics.stepProjectile(bazooka, FIXED_DT, wind, 580, mask, []);
    Physics.stepProjectile(grenade, FIXED_DT, wind, 580, mask, []);

    expect(bazooka.vx).toBeCloseTo(200 + wind * WIND_ACCEL_SCALE * FIXED_DT, 4);
    expect(grenade.vx).toBeCloseTo(200, 4);
  });

  it('allows Shadow Ball to pierce up to 28px of thin terrain before detonating on exit', () => {
    const mask = new TerrainMask(600, 400);
    // 14px thick wall from x = 200 to x = 213
    for (let y = 100; y < 300; y++) {
      for (let x = 200; x <= 213; x++) {
        mask.set(x, y, TERRAIN_EARTH);
      }
    }

    const shadowBall = makeProjectile({
      weaponId: 'shadow_ball',
      kind: 'piercing',
      x: 190,
      y: 200,
      vx: 600,
      vy: 0,
      affectedByWind: 0,
      gravityScale: 0,
      pierceRemaining: 28,
    });

    let exploded = false;
    for (let i = 0; i < 10 && !exploded; i++) {
      const out = Physics.stepProjectile(shadowBall, FIXED_DT, 0, 380, mask, []);
      if (out.exploded) exploded = true;
    }

    expect(exploded).toBe(true);
    // Detonated right after exiting the 14px wall!
    expect(shadowBall.x).toBeGreaterThanOrEqual(213);
    expect(shadowBall.x).toBeLessThanOrEqual(220);
  });

  it('triggers Super Pokéball backup fuse so it never bounces forever on slopes or crevices', () => {
    const mask = new TerrainMask(600, 400);
    // Steep V-shaped crevice where ny < -0.4 rest condition might not trigger
    for (let y = 200; y < 380; y++) {
      for (let x = 200; x < 245; x++) mask.set(x, y, TERRAIN_EARTH);
      for (let x = 255; x < 300; x++) mask.set(x, y, TERRAIN_EARTH);
    }

    const holy = makeProjectile({
      weaponId: 'super_pokeball',
      kind: 'holy',
      x: 250,
      y: 180,
      vx: 30,
      vy: 0,
      restitution: 0.25,
      affectedByWind: 0,
      holyCountdown: 1.2,
    });

    let exploded = false;
    for (let i = 0; i < 60 * 8 && !exploded; i++) {
      const out = Physics.stepProjectile(holy, FIXED_DT, 0, 390, mask, []);
      if (out.exploded) exploded = true;
    }
    expect(exploded).toBe(true);
  });

  it('allows high legitimate ballistic shots to arc past y=-420 and fall back down instead of vanishing', () => {
    const mask = new TerrainMask(600, 1000);
    for (let x = 0; x < 600; x++) {
      for (let y = 750; y < 990; y++) mask.set(x, y, TERRAIN_EARTH);
    }
    const hydroPump = makeProjectile({
      weaponId: 'hydro_pump',
      x: 300,
      y: 578,
      vx: 15,
      vy: -1020,
      affectedByWind: 0,
      gravityScale: 1.0,
    });

    let minY = hydroPump.y;
    let exploded = false;
    let vanished = false;
    for (let i = 0; i < 60 * 6 && !exploded && !vanished; i++) {
      const out = Physics.stepProjectile(hydroPump, FIXED_DT, 0, 980, mask, []);
      minY = Math.min(minY, hydroPump.y);
      if (out.exploded) exploded = true;
      if (out.drowned) vanished = true;
    }
    expect(minY).toBeLessThan(-400);
    expect(vanished).toBe(false);
    expect(exploded).toBe(true);
  });

  it('terminates extreme low-gravity projectiles escaping past the upper sky boundary (-2800)', () => {
    const mask = new TerrainMask(600, 400);
    const upward = makeProjectile({
      x: 300,
      y: 50,
      vx: 0,
      vy: -1600,
      affectedByWind: 0,
      gravityScale: 0.05,
    });

    let terminated = false;
    for (let i = 0; i < 60 * 4 && !terminated; i++) {
      const out = Physics.stepProjectile(upward, FIXED_DT, 0, 380, mask, []);
      if (out.drowned) terminated = true;
    }
    expect(terminated).toBe(true);
  });
});
