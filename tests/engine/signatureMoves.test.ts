import { describe, expect, it } from 'vitest';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { getSignatureForSkin, ROLE_SIGNATURE, SIGNATURE_TUNING } from '../../src/data/signatureMoves';
import { CombatResolver, effectivenessFor } from '../../src/engine/CombatResolver';
import { GameEngine } from '../../src/engine/GameEngine';
import { applyHitToWorm, damageBreakdownText } from '../../src/engine/game/combat';
import { signatureBits } from '../../src/engine/game/networkSnapshot';
import { WeaponExecutor } from '../../src/engine/WeaponExecutor';
import { FIXED_DT, MatchConfig } from '../../src/engine/types';
import type { PokemonSkinId } from '../../src/data/pokemonSkins';

function config(playerSkin: PokemonSkinId, enemySkin: PokemonSkinId = 'blastworm', extra: Partial<MatchConfig> = {}): MatchConfig {
  return {
    teams: [
      { id: 'a', name: 'A', color: '#f00', controller: 'human', members: [{ name: 'p1', skinId: playerSkin }, { name: 'p2', skinId: 'pikaworm' }] },
      { id: 'b', name: 'B', color: '#00f', controller: 'ai_lv3', members: [{ name: 'e1', skinId: enemySkin }] },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: 4242,
    turnTime: 30,
    suddenDeathTurn: 0,
    crateFrequency: 0,
    humanFirst: true,
    weatherEnabled: false,
    ...extra,
  } as MatchConfig;
}

function toPlayerControl(eng: GameEngine): void {
  for (let i = 0; i < 400 && eng.turnMachine.phase !== 'PLAYER_CONTROL'; i++) eng.fixedStep(FIXED_DT);
  expect(eng.turnMachine.phase).toBe('PLAYER_CONTROL');
}

describe('signature moves: design data', () => {
  it('every Poké-Worm has a named signature from its role, and all six verbs exist', () => {
    const kinds = new Set<string>();
    for (const skin of POKEMON_SKINS) {
      const sig = getSignatureForSkin(skin.id);
      expect(sig.kind).toBe(ROLE_SIGNATURE[skin.role]);
      expect(sig.name.length).toBeGreaterThan(3);
      kinds.add(sig.kind);
    }
    expect(kinds.size).toBe(6);
    // Names are the species' own, so swapping creature reads as a different move
    expect(new Set(POKEMON_SKINS.map((s) => getSignatureForSkin(s.id).name)).size).toBe(POKEMON_SKINS.length);
  });
});

describe('signature moves: engine', () => {
  it('has one charge per match and only fires in free control', () => {
    const eng = new GameEngine(config('onixworm'));
    expect(eng.useSignature()).toBe(false); // still TURN_INTRO
    toPlayerControl(eng);
    const worm = eng.getActiveWorm()!;
    expect(worm.skinId).toBe('onixworm');
    expect(eng.useSignature()).toBe(true);
    expect(worm.signatureUsed).toBe(true);
    expect(eng.useSignature()).toBe(false);
  });

  it('Baluarte (tank): no knockback and -30% damage until its next turn', () => {
    const eng = new GameEngine(config('onixworm'));
    toPlayerControl(eng);
    const worm = eng.getActiveWorm()!;
    eng.useSignature();
    expect(worm.signatureGuard).toBe(true);
    const hp = worm.hp;
    const vx = worm.vx;
    applyHitToWorm(eng, {
      wormId: worm.id, damage: 20, knockbackVx: 400, knockbackVy: -300, effectivenessLabel: null,
      effectivenessCategory: 'neutral', typeMultiplier: 1, appliedStatus: null, passiveTriggered: null,
    }, undefined, 'b');
    expect(worm.hp).toBe(hp - Math.round(20 * SIGNATURE_TUNING.bulwarkDamageTaken));
    expect(worm.vx).toBe(vx);
  });

  it('Furia (brawler) launches ×1.8 on the attack of this turn', () => {
    const eng = new GameEngine(config('machworm'));
    toPlayerControl(eng);
    const attacker = eng.getActiveWorm()!;
    const target = eng.worms.find((w) => w.teamId === 'b')!;
    eng.useSignature();
    target.vx = 0;
    applyHitToWorm(eng, {
      wormId: target.id, damage: 5, knockbackVx: 100, knockbackVy: -50, effectivenessLabel: null,
      effectivenessCategory: 'neutral', typeMultiplier: 1, appliedStatus: null, passiveTriggered: null,
    }, attacker, 'a');
    expect(target.vx).toBeCloseTo(100 * SIGNATURE_TUNING.furyKnockback, 5);
  });

  it('Adaptación (hybrid) uses the more effective of its own type and the weapon type', () => {
    const eng = new GameEngine(config('charizorm', 'venuworm'));
    toPlayerControl(eng);
    const attacker = eng.getActiveWorm()!;
    const grass = eng.worms.find((w) => w.teamId === 'b')!;
    // A water attack on a grass worm is weak, Charizorm's fire is super effective
    expect(effectivenessFor('water', grass, attacker).category).toBe('weak');
    eng.useSignature();
    const adapted = effectivenessFor('water', grass, attacker);
    expect(adapted.category).toBe('super');
    expect(adapted.adapted).toBe(true);
  });

  it('Ojo de Halcón (artillery) shoots this turn without wind', () => {
    const eng = new GameEngine(config('blastworm', 'charizorm'));
    toPlayerControl(eng);
    const worm = eng.getActiveWorm()!;
    const team = eng.getActiveTeam()!;
    eng.selectWeapon('flamethrower');
    const windy = WeaponExecutor.createChargedProjectile(worm, team, 0.6, 'p1');
    eng.useSignature();
    const calm = WeaponExecutor.createChargedProjectile(worm, team, 0.6, 'p2');
    expect(calm.affectedByWind).toBe(0);
    expect(windy.affectedByWind).toBeGreaterThanOrEqual(0);
  });

  it('Pulso Vital (support) heals nearby allies and does not end the turn', () => {
    const eng = new GameEngine(config('venuworm'));
    toPlayerControl(eng);
    const worm = eng.getActiveWorm()!;
    const ally = eng.worms.find((w) => w.teamId === 'a' && w.id !== worm.id)!;
    ally.x = worm.x + 50;
    ally.y = worm.y;
    worm.hp = worm.maxHp - 40;
    ally.hp = ally.maxHp - 10;
    ally.status.poisonTurns = 2;
    eng.useSignature();
    expect(worm.hp).toBe(worm.maxHp - 40 + SIGNATURE_TUNING.vitalPulseHeal);
    expect(ally.hp).toBe(ally.maxHp);
    expect(ally.status.poisonTurns).toBe(0);
    expect(eng.turnMachine.phase).toBe('PLAYER_CONTROL');
  });

  it('armed moves end with the turn and travel over the network as bits', () => {
    const eng = new GameEngine(config('pikaworm'));
    toPlayerControl(eng);
    const worm = eng.getActiveWorm()!;
    eng.useSignature();
    expect(signatureBits(worm)).toBe(1 | 2);
    // End the turn by timing out, then reach the next turn intro
    eng.turnMachine.turnTimer = 0.01;
    for (let i = 0; i < 2000 && eng.getActiveTeam()?.id === 'a'; i++) eng.fixedStep(FIXED_DT);
    expect(worm.signatureArmed).toBe(false);
    expect(worm.signatureUsed).toBe(true);
  });

  it('breakdown line lists stacked multipliers only for a real, layered hit', () => {
    expect(damageBreakdownText({ damage: 30, factors: ['×1.75 Tipo', '+25% Vidasfera', '+15% Perfecto', '+20% Lluvia'] } as never)).toBe(
      '×1.75 Tipo · +25% Vidasfera · +15% Perfecto',
    );
    expect(damageBreakdownText({ damage: 30, factors: ['×1.75 Tipo'] } as never)).toBeNull();
    expect(damageBreakdownText({ damage: 5, factors: ['×1.75 Tipo', '+25% Vidasfera'] } as never)).toBeNull();
  });

  it('the resolver explains its multipliers (type, item, weather)', () => {
    const eng = new GameEngine(config('blastworm', 'charizorm'));
    const attacker = eng.worms.find((w) => w.teamId === 'a')!;
    attacker.heldItem = 'life_orb';
    const target = eng.worms.find((w) => w.teamId === 'b')!;
    const hits = CombatResolver.resolveExplosion({
      cx: target.x, cy: target.y, blastRadius: 60, baseDamage: 30, weaponKnockback: 1,
      attackType: 'water', weaponId: 'hydro_pump', attacker, worms: [target], rng: eng.rng, weather: 'rain',
    });
    const f = hits[0].factors ?? [];
    expect(f.some((x) => x.includes('Tipo'))).toBe(true);
    expect(f).toContain('+25% Vidasfera');
    expect(f).toContain('+20% Lluvia');
  });

  it('a lethal hit on a rival triggers a longer freeze and a camera punch', () => {
    const eng = new GameEngine(config('machworm'));
    toPlayerControl(eng);
    const attacker = eng.getActiveWorm()!;
    const target = eng.worms.find((w) => w.teamId === 'b')!;
    target.hp = 5;
    target.heldItem = 'none';
    applyHitToWorm(eng, {
      wormId: target.id, damage: 30, knockbackVx: 0, knockbackVy: 0, effectivenessLabel: null,
      effectivenessCategory: 'neutral', typeMultiplier: 1, appliedStatus: null, passiveTriggered: null,
    }, attacker, 'a');
    expect(eng.hitstopTimer).toBeGreaterThanOrEqual(0.08);
    expect(eng.camera.punch).toBeGreaterThan(0);
  });
});
