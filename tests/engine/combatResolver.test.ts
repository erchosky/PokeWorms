import { describe, expect, it } from 'vitest';
import { getSkinById, PokemonSkinId } from '../../src/data/pokemonSkins';
import {
  getTypeEffectiveness,
  REDUCED_IMMUNITY,
  SUPER_EFFECTIVE,
} from '../../src/data/typeChart';
import { CombatResolver } from '../../src/engine/CombatResolver';
import { PRNG } from '../../src/engine/PRNG';
import { TERRAIN_ROCK, TerrainMask } from '../../src/engine/TerrainMask';
import { WormEntity } from '../../src/engine/types';

function makeWorm(id: string, skinId: PokemonSkinId, x: number, y: number): WormEntity {
  const skin = getSkinById(skinId);
  return {
    id,
    teamId: 't1',
    name: skin.name,
    skinId,
    type: skin.type,
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    facing: 1,
    aimAngle: 0,
    hp: skin.baseHp,
    maxHp: skin.baseHp,
    alive: true,
    drowned: false,
    grounded: true,
    tumbling: false,
    skidding: false,
    slopeAngle: 0,
    walkCycle: 0,
    animState: 'idle',
    hurtTimer: 0,
    status: { burnTurns: 0, poisonTurns: 0, paralyzeTurns: 0 },
    pendingDamage: 0,
    compensatedReady: skinId === 'dragoworm',
    isCharging: false,
    chargeRatio: 0,
    airSpinAngle: 0,
    stamina: skin.maxStamina,
    maxStamina: skin.maxStamina,
    evolutionCharge: 0,
    evolved: false,
    rope: {
      active: false,
      anchorX: 0,
      anchorY: 0,
      length: 0,
      shooting: false,
      tipX: 0,
      tipY: 0,
      dirX: 0,
      dirY: 0,
    },
    dig: {
      active: false,
      remaining: 0,
      dirX: 1,
      dirY: 0,
      hitWormIds: new Set<string>(),
    },
  };
}

describe('CombatResolver & TypeChart', () => {
  it('enforces 10x10 type chart multipliers and knockback bonuses', () => {
    const fireVsGrass = getTypeEffectiveness('fire', 'grass');
    expect(fireVsGrass.multiplier).toBe(SUPER_EFFECTIVE);
    expect(fireVsGrass.knockbackMod).toBe(1.35);
    expect(fireVsGrass.label).toBe('¡SÚPER EFICAZ!');

    const ghostVsNormal = getTypeEffectiveness('ghost', 'normal');
    expect(ghostVsNormal.multiplier).toBe(REDUCED_IMMUNITY);
    expect(ghostVsNormal.knockbackMod).toBe(0.5);

    const elecVsRock = getTypeEffectiveness('electric', 'rock');
    expect(elecVsRock.multiplier).toBe(REDUCED_IMMUNITY);
  });

  it('applies Charizorm Mar Llamas (+20% damage at <= 35 HP) and Dragoworm Compensación (-30% at 100% HP)', () => {
    const rng = new PRNG(42);
    const charizorm = makeWorm('c1', 'charizorm', 100, 100);
    const dragoworm = makeWorm('d1', 'dragoworm', 150, 100);

    // Direct hit with full HP Charizorm vs 100% HP Dragoworm
    // Fire vs Dragon = 0.6x; Dragoworm Compensación = 0.7x; base 40 -> round(40 * 1.0 * 0.6 * 1.0 * 0.7) = 17
    const fullHpHit = CombatResolver.resolveExplosion({
      cx: 150,
      cy: 100,
      blastRadius: 50,
      baseDamage: 40,
      weaponKnockback: 1.0,
      attackType: 'fire',
      weaponId: 'flamethrower',
      attacker: charizorm,
      worms: [dragoworm],
      rng,
    });
    expect(fullHpHit).toHaveLength(1);
    expect(fullHpHit[0].damage).toBe(17);
    expect(fullHpHit[0].passiveTriggered).toBe('Compensación');

    // Now Charizorm drops to 30 HP (Mar Llamas active -> +20%) and Dragoworm is injured
    charizorm.hp = 30;
    dragoworm.hp = 80;
    dragoworm.compensatedReady = false;
    // round(40 * 1.0 * 0.6 * 1.2 * 1.0) = 29
    const blazeHit = CombatResolver.resolveExplosion({
      cx: 150,
      cy: 100,
      blastRadius: 50,
      baseDamage: 40,
      weaponKnockback: 1.0,
      attackType: 'fire',
      weaponId: 'flamethrower',
      attacker: charizorm,
      worms: [dragoworm],
      rng,
    });
    expect(blazeHit[0].damage).toBe(29);
  });

  it('applies Tyranworm Piel Dura (-15% explosion dmg) and Mewtworm Presión (+15% special radius)', () => {
    const rng = new PRNG(99);
    const mewtworm = makeWorm('m1', 'mewtworm', 100, 100);
    const tyranworm = makeWorm('t1', 'tyranworm', 140, 100);

    const effRadius = CombatResolver.getEffectiveBlastRadius(
      mewtworm,
      'shadow_ball',
      44,
    );
    expect(effRadius).toBe(Math.round(44 * 1.15));

    // Ghost vs Rock = 1.0x; Tyranworm Piel Dura = 0.85x; base 40 -> 34
    const hit = CombatResolver.resolveExplosion({
      cx: 140,
      cy: 100,
      blastRadius: effRadius,
      baseDamage: 40,
      weaponKnockback: 1.0,
      attackType: 'ghost',
      weaponId: 'shadow_ball',
      attacker: mewtworm,
      worms: [tyranworm],
      rng,
    });
    expect(hit[0].damage).toBe(34);
  });

  it('computes fall damage above 480 px/s and makes Gengworm immune', () => {
    const pikaworm = makeWorm('p1', 'pikaworm', 100, 100);
    const gengworm = makeWorm('g1', 'gengworm', 100, 100);

    expect(CombatResolver.computeFallDamage(pikaworm, 450)).toBe(0);
    expect(CombatResolver.computeFallDamage(pikaworm, 680)).toBe(
      Math.round((680 - 480) * 0.045),
    );
    expect(CombatResolver.computeFallDamage(gengworm, 900)).toBe(0);
  });

  it('applies Machworm Agallas bonus on melee and immune statuses for Charizorm/Pikaworm', () => {
    const machworm = makeWorm('ma1', 'machworm', 100, 100);
    const snorworm = makeWorm('s1', 'snorworm', 124, 100);
    const charizorm = makeWorm('ch1', 'charizorm', 200, 100);
    const pikaworm = makeWorm('pk1', 'pikaworm', 240, 100);

    // Fighting vs Normal = 1.75x; Machworm melee passive = 1.25x; base 28 -> round(28 * 1.75 * 1.25) = 61
    const melee = CombatResolver.resolveMelee({
      attacker: machworm,
      weaponId: 'iron_tail',
      dirX: 1,
      dirY: 0,
      worms: [machworm, snorworm],
    });
    expect(melee).toHaveLength(1);
    expect(melee[0].damage).toBe(61);

    expect(CombatResolver.applyStatus(charizorm, 'burn')).toBe(false);
    expect(CombatResolver.applyStatus(pikaworm, 'paralyze')).toBe(false);
    expect(CombatResolver.applyStatus(snorworm, 'poison')).toBe(true);
    expect(snorworm.status.poisonTurns).toBe(3);
  });

  it('blocks Iron Tail melee strikes when a solid terrain wall stands between attacker and target', () => {
    const machworm = makeWorm('ma2', 'machworm', 100, 100);
    const target = makeWorm('t2', 'snorworm', 128, 100);
    const mask = new TerrainMask(300, 300);
    for (let y = 70; y <= 130; y++) {
      for (let x = 112; x <= 116; x++) mask.set(x, y, TERRAIN_ROCK);
    }

    const blocked = CombatResolver.resolveMelee({
      attacker: machworm,
      weaponId: 'iron_tail',
      dirX: 1,
      dirY: 0,
      worms: [machworm, target],
      terrain: mask,
    });
    expect(blocked).toHaveLength(0);
  });
});
