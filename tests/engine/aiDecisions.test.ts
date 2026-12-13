import { describe, expect, it, vi } from 'vitest';
import { choosePickup, mineAhead, spreadDirection } from '../../src/engine/ai/positioning';
import { buildShotPlan } from '../../src/engine/ai/shotPlanning';
import { TerrainMask, TERRAIN_ROCK } from '../../src/engine/TerrainMask';
import { PRNG } from '../../src/engine/PRNG';
import type { CrateEntity, TeamState, WormEntity } from '../../src/engine/types';

const worm = { id: 'a', teamId: 'blue', x: 200, y: 200, hp: 100, maxHp: 100, alive: true,
  status: { poisonTurns: 0, burnTurns: 0, paralyzeTurns: 0 } } as WormEntity;
const crate = (kind: CrateEntity['kind'], x: number) =>
  ({ id: kind, kind, x, y: 200, grounded: true, alive: true }) as CrateEntity;

describe('Decisiones de la CPU', () => {
  it('reserva las curas y prioriza una cura útil aunque haya munición más cerca', () => {
    const ammo = crate('ammo', 240), heal = crate('medkit', 130);
    const choose = (w: WormEntity) => choosePickup(w, [ammo, heal], () => true);
    expect(choose(worm)).toBe(ammo);
    expect(choose({ ...worm, hp: 30 })).toBe(heal);
    expect(choose({ ...worm, status: { ...worm.status, burnTurns: 1 } })).toBe(heal);
  });

  it('evita los caminos minados sin impedir la huida', () => {
    const mines = [crate('mine', 245)];
    expect(mineAhead(worm, 1, mines)).toBe(true);
    expect(mineAhead(worm, -1, mines)).toBe(false);
    expect(choosePickup(worm, [...mines, crate('ammo', 278)], () => true)).toBeUndefined();
  });

  it('se separa del aliado más próximo solo ante riesgo de daño de área', () => {
    const team = [worm, { ...worm, id: 'b', x: 160 }, { ...worm, id: 'c', x: 222, teamId: 'red' }];
    expect(spreadDirection(worm, team, 0)).toBe(0);
    expect(spreadDirection(worm, team, 42)).toBe(1);
    expect(spreadDirection(worm, [worm, { ...team[1], alive: false }], 42)).toBe(0);
  });

  it('comprueba escudos, roca, aliados detrás del objetivo y la explosión final', () => {
    const terrain = new TerrainMask();
    const enemy = { ...worm, id: 'b', teamId: 'red', x: 400 };
    const rng = new PRNG(1);
    vi.spyOn(rng, 'chance').mockReturnValue(true);
    const plan = (...others: WormEntity[]) => buildShotPlan({
      worm, controller: 'ai_lv5', rng, terrain, wind: 0, waterLevel: 980,
      worms: [worm, ...others], disallowTeleport: false,
      team: { turnsTaken: 4, ammo: { hyper_beam: 1 } } as TeamState,
    }).weaponId;
    expect(plan(enemy)).toBe('hyper_beam');
    expect(plan(enemy, { ...worm, id: 'c', x: 530 })).not.toBe('hyper_beam');
    expect(plan(enemy, { ...worm, id: 'c', x: 672, y: 247 })).not.toBe('hyper_beam');
    expect(plan({ ...enemy, shieldActive: true })).not.toBe('hyper_beam');
    terrain.set(298, 196, TERRAIN_ROCK);
    expect(plan(enemy)).not.toBe('hyper_beam');
  });
});
