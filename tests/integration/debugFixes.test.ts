import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MATCH_GAMEPLAY_SFX } from '../../src/audio/SoundEngine';
import { AccountStore } from '../../server/storage/AccountStore';
import { CrateManager } from '../../src/engine/CrateManager';
import { GameEngine } from '../../src/engine/GameEngine';
import { PRNG } from '../../src/engine/PRNG';
import { TurnMachine } from '../../src/engine/TurnMachine';
import { CrateEntity, FIXED_DT, MatchConfig } from '../../src/engine/types';
import { sanitizeMatchConfig } from '../../src/store/useGameStore';

function baseConfig(seed: number): MatchConfig {
  return {
    teams: [
      {
        id: 'a',
        name: 'A',
        color: '#f00',
        controller: 'ai_lv3',
        members: [
          { name: 'x', skinId: 'charizorm' },
          { name: 'y', skinId: 'pikaworm' },
        ],
      },
      {
        id: 'b',
        name: 'B',
        color: '#00f',
        controller: 'ai_lv3',
        members: [
          { name: 'z', skinId: 'blastworm' },
          { name: 'w', skinId: 'venuworm' },
        ],
      },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed,
    turnTime: 30,
    suddenDeathTurn: 3,
    crateFrequency: 1,
  } as MatchConfig;
}

describe('Debug-audit fixes', () => {
  it('save/resume keeps kill credit, HP-bar animation, last weapon, skillshots and first blood', () => {
    const a = new GameEngine(baseConfig(4242));
    for (let i = 0; i < 4000; i++) a.fixedStep(FIXED_DT);
    let guard = 0;
    while (a.turnMachine.phase !== 'PLAYER_CONTROL' && guard++ < 20000) a.fixedStep(FIXED_DT);
    const victim = a.worms[0];
    victim.lastDamagedByTeamId = 'b';
    victim.lastDamagedByWormId = a.worms[2].id;
    victim.lastDamagedAt = a.elapsedTime - 1;
    victim.displayHp = 42;
    victim.lastWeaponId = 'seed_bomb';
    a.skillshots.totalBonusXp = 35;

    const saved = JSON.parse(JSON.stringify(a.exportLocalSaveState()));
    const b = new GameEngine(saved.config);
    b.restoreLocalSaveState(saved);
    const restored = b.worms[0];
    expect(restored.lastDamagedByTeamId).toBe('b');
    expect(restored.lastDamagedByWormId).toBe(a.worms[2].id);
    expect(restored.displayHp).toBe(42);
    expect(restored.lastWeaponId).toBe('seed_bomb');
    expect(b.skillshots.totalBonusXp).toBe(35);
    expect(b.elapsedTime).toBeCloseTo(a.elapsedTime, 5);
    expect(b.combatLog.length).toBe(a.combatLog.length);
  });

  it('after a sudden-death update that moved worms, the next turn waits for them to settle', () => {
    let wormsSettled = false;
    let crates = 0;
    const tm = new TurnMachine(
      { turnTime: 20, suddenDeathTurn: 1 },
      {
        onPhaseEnter: () => undefined,
        onActionFailsafeTimeout: () => undefined,
        hasActiveProjectilesOrActions: () => false,
        areAllWormsSettled: () => wormsSettled,
        shouldDropCrate: () => {
          crates++;
          return false;
        },
        isMatchOver: () => false,
        isActiveWormAliveForRetreat: () => true,
        getActiveWeaponHasNoRetreat: () => false,
      },
    );
    tm.startMatch();
    tm.update(1.05);
    tm.beginAction();
    tm.update(0.05);
    tm.update(5);
    wormsSettled = true;
    tm.update(0.05); // SETTLING -> DAMAGE_RESOLUTION
    tm.update(1.3); // -> SUDDEN_DEATH_UPDATE
    expect(tm.phase).toBe('SUDDEN_DEATH_UPDATE');
    const cratesBefore = crates;
    wormsSettled = false; // tremors knocked worms around
    tm.update(3);
    expect(tm.phase).toBe('SETTLING');
    wormsSettled = true;
    tm.update(0.05);
    expect(tm.phase).toBe('DAMAGE_RESOLUTION');
    tm.update(1.3);
    // Straight to the next turn: no second crate roll, no second sudden-death pass
    expect(tm.phase).toBe('VICTORY_CHECK');
    expect(crates).toBe(cratesBefore);
  });

  it('sanitizeMatchConfig repairs a saved setup with removed ids', () => {
    const broken = {
      ...baseConfig(7),
      biome: 'atlantis',
      topography: 'spiral',
      scheme: 'removed_scheme',
      suddenDeathVariant: 'meteor_rain',
      turnTime: 'abc',
      teams: [
        { id: 'a', name: '', color: '#f00', controller: 'ai_lv99', members: [{ name: 'x', skinId: 'nope', heldItem: 'excalibur' }] },
        { id: 'b', name: 'B', color: '#f00', controller: 'human', members: [] },
      ],
    } as unknown as MatchConfig;
    const cfg = sanitizeMatchConfig(broken);
    expect(cfg.biome).toBe('kanto_meadow');
    expect(cfg.topography).toBe('islands');
    expect(cfg.scheme).toBeUndefined();
    expect(cfg.suddenDeathVariant).toBeUndefined();
    expect(cfg.turnTime).toBe(35);
    expect(cfg.teams[0].controller).toBe('human');
    expect(cfg.teams[0].members[0].heldItem).toBe('none');
    expect(cfg.teams[1].members.length).toBeGreaterThan(0);
    expect(cfg.teams[0].color).not.toBe(cfg.teams[1].color);
    expect(() => new GameEngine(cfg)).not.toThrow();
  });

  it('an item crate never overwrites the unused held item the player chose', () => {
    const eng = new GameEngine(baseConfig(11));
    const worm = eng.worms[0];
    worm.heldItem = 'focus_sash';
    worm.heldItemUsed = false;
    worm.hp = 50;
    const crate = { kind: 'held_item' } as CrateEntity;
    const noop = () => undefined;
    CrateManager.resolvePickup(crate, worm, eng.teams[0], new PRNG(1), {
      emitFloatingText: noop,
      pushLog: noop,
      triggerTrapBlast: noop,
      triggerWeatherShift: noop,
    });
    expect(worm.heldItem).toBe('focus_sash');
    expect(worm.hp).toBe(70);

    worm.heldItemUsed = true;
    CrateManager.resolvePickup(crate, worm, eng.teams[0], new PRNG(1), {
      emitFloatingText: noop,
      pushLog: noop,
      triggerTrapBlast: noop,
      triggerWeatherShift: noop,
    });
    expect(worm.heldItemUsed).toBe(false);
  });

  it('findStateCorruption flags NaN worms so the server can void a corrupted match', () => {
    const eng = new GameEngine(baseConfig(3));
    expect(eng.findStateCorruption()).toBeNull();
    eng.worms[1].x = Number.NaN;
    expect(eng.findStateCorruption()).toMatch(/non-finite/);
  });

  it('match SFX preload set excludes menu-only stingers, ambients and cries', () => {
    expect(MATCH_GAMEPLAY_SFX.length).toBeGreaterThan(100);
    expect(MATCH_GAMEPLAY_SFX.some((n) => n.startsWith('ambient_') || n.startsWith('cry_'))).toBe(false);
    expect(MATCH_GAMEPLAY_SFX).not.toContain('level_up');
    expect(MATCH_GAMEPLAY_SFX).toContain('explosion_small');
  });

  it('admin tools: owner can issue a fresh recovery code, list players and follow their activity', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-admin-'));
    const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const reg = await store.register('perdido', 'Pikachu!2026', 'Perdido', 'pikaworm');
      await expect(store.adminIssueRecoveryCode('noexiste')).rejects.toThrow();
      const issued = await store.adminIssueRecoveryCode('Perdido');
      expect(issued.username).toBe('perdido');
      expect(issued.recoveryCode).not.toBe(reg.recoveryCode);
      // The code the player had before stops working; the one the owner sent works
      await expect(store.recoverWithCode('perdido', reg.recoveryCode!, 'Charmander!2026')).rejects.toThrow();
      await expect(store.recoverWithCode('perdido', issued.recoveryCode, 'Charmander!2026')).resolves.toBeTruthy();

      store.recordActivity(reg.account.id, 'offline_match', { mode: 'vs_cpu', outcome: 'win', kos: 2 });
      const activity = store.adminListActivity(10);
      expect(activity[0]).toMatchObject({ username: 'perdido', kind: 'offline_match' });
      expect(activity[0].detail.outcome).toBe('win');
      expect(store.adminListActivity(10, 'otro')).toEqual([]);

      const players = store.adminListAccounts();
      expect(players[0]).toMatchObject({ username: 'perdido', offlineMatches: 1, hasRecoveryCode: true });

      store.writeMeta('k', 'v');
      expect(store.readMeta('k')).toBe('v');
    } finally {
      store.close?.();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('password recovery: code at signup, reset with it, used code stops working, regeneration', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-recover-'));
    const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const reg = await store.register('olvidadizo', 'Pikachu!2026', 'Olvi', 'pikaworm');
      expect(reg.recoveryCode).toMatch(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);

      await expect(store.recoverWithCode('olvidadizo', 'AAAAA-AAAAA-AAAAA-AAAAA', 'Charmander!2026')).rejects.toThrow();

      const rec = await store.recoverWithCode('olvidadizo', reg.recoveryCode!.toLowerCase(), 'Charmander!2026');
      expect(rec.account.username).toBe('olvidadizo');
      expect(rec.recoveryCode).toBeTruthy();
      expect(rec.recoveryCode).not.toBe(reg.recoveryCode);
      // Old password and the already-used code no longer work; the new password does
      await expect(store.login('olvidadizo', 'Pikachu!2026')).rejects.toThrow();
      await expect(store.recoverWithCode('olvidadizo', reg.recoveryCode!, 'Bulbasaur!2026')).rejects.toThrow();
      await expect(store.login('olvidadizo', 'Charmander!2026')).resolves.toBeTruthy();

      await expect(store.regenerateRecoveryCode(rec.account.id, 'wrong-password')).rejects.toThrow();
      const fresh = await store.regenerateRecoveryCode(rec.account.id, 'Charmander!2026');
      await expect(store.recoverWithCode('olvidadizo', rec.recoveryCode!, 'Bulbasaur!2026')).rejects.toThrow();
      await expect(store.recoverWithCode('olvidadizo', fresh, 'Bulbasaur!2026')).resolves.toBeTruthy();
    } finally {
      store.close?.();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
