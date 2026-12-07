import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validatePasswordStrength } from '../server/security/textSanitizer';
import { AccountStore } from '../server/storage/AccountStore';
import { SAFETY_SUDDEN_DEATH_ROUND, TurnMachine } from '../src/engine/TurnMachine';

async function withStore(fn: (store: AccountStore, ids: [string, string]) => Promise<void>) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-fair-'));
  const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
  try {
    const a = await store.register('fair_red', 'Pikachu!2026', 'Rojo', 'pikaworm');
    const b = await store.register('fair_blue', 'Squirtle!2026', 'Azul', 'charizorm');
    await fn(store, [a.account.id, b.account.id]);
  } finally {
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe('Ranked fairness & safety nets', () => {
  it('never takes ELO from a player who lost to an opponent covered by the CPU', async () => {
    await withStore(async (store, [red, blue]) => {
      const deltas = store.recordRankedMatch(
        '1v1',
        [
          { playerId: red, displayName: 'Rojo', teamIndex: 0, damageDealt: 50, kos: 0 },
          // Blue dropped, the CPU finished the match for them and won: no credit, no penalty
          { playerId: blue, displayName: 'Azul', teamIndex: 1, damageDealt: 120, kos: 2, excluded: true },
        ],
        1,
        false,
        { totalTurns: 8, durationSec: 200, noLossTeamIndex: 0 },
      );
      expect(deltas).toHaveLength(0);
    });
  });

  it('an early surrender still costs the quitter ELO, but awards nothing to the winner', async () => {
    await withStore(async (store, [red, blue]) => {
      const deltas = store.recordRankedMatch(
        '1v1',
        [
          { playerId: red, displayName: 'Rojo', teamIndex: 0, damageDealt: 0, kos: 0 },
          { playerId: blue, displayName: 'Azul', teamIndex: 1, damageDealt: 0, kos: 0 },
        ],
        1,
        false,
        { totalTurns: 1, durationSec: 12, lossesOnly: true },
      );
      expect(deltas).toHaveLength(1);
      expect(deltas[0].playerId).toBe(red);
      expect(deltas[0].eloDelta).toBeLessThan(0);
    });
  });

  it('rejects passwords made only of sequences or repeats', () => {
    for (const weak of ['abc12345', '1234abcd', 'zyx98765']) {
      expect(validatePasswordStrength(weak, 'trainer')).not.toBeNull();
    }
    for (const ok of ['Pikachu42!', 'mipokemon7', 'trainer2024']) {
      expect(validatePasswordStrength(ok, 'someone')).toBeNull();
    }
  });

  it('starts sudden death at the safety round even when it is set to Off', () => {
    let matchOver = false;
    const tm = new TurnMachine(
      { turnTime: 20, suddenDeathTurn: 0 },
      {
        onPhaseEnter: () => {},
        hasActiveProjectilesOrActions: () => false,
        areAllWormsSettled: () => true,
        shouldDropCrate: () => false,
        isMatchOver: () => matchOver,
        isActiveWormAliveForRetreat: () => true,
        getActiveWeaponHasNoRetreat: () => false,
      },
    );
    tm.startMatch();
    const runTurn = () => {
      for (let i = 0; i < 60 * 60 && tm.phase !== 'TURN_INTRO'; i++) tm.update(1 / 60);
      for (let i = 0; i < 60 * 60 && tm.phase === 'TURN_INTRO'; i++) tm.update(1 / 60);
      for (let i = 0; i < 60 * 60 && tm.phase !== 'TURN_INTRO'; i++) tm.update(1 / 60);
    };
    tm.setRoundCount(SAFETY_SUDDEN_DEATH_ROUND - 1);
    runTurn();
    expect(tm.suddenDeathActive).toBe(false);
    tm.setRoundCount(SAFETY_SUDDEN_DEATH_ROUND);
    runTurn();
    expect(tm.suddenDeathActive).toBe(true);
    matchOver = true;
  });

  it('cancelling a charge returns to control without refilling the turn timer', () => {
    const tm = new TurnMachine(
      { turnTime: 20, suddenDeathTurn: 8 },
      {
        onPhaseEnter: () => {},
        hasActiveProjectilesOrActions: () => false,
        areAllWormsSettled: () => true,
        shouldDropCrate: () => false,
        isMatchOver: () => false,
        isActiveWormAliveForRetreat: () => true,
        getActiveWeaponHasNoRetreat: () => false,
      },
    );
    tm.startMatch();
    while (tm.phase !== 'PLAYER_CONTROL') tm.update(1 / 60);
    for (let i = 0; i < 300; i++) tm.update(1 / 60);
    tm.beginCharging();
    expect(tm.phase).toBe('CHARGING');
    const before = tm.turnTimer;
    tm.cancelChargingToControl();
    expect(tm.phase).toBe('PLAYER_CONTROL');
    expect(tm.turnTimer).toBe(before);
  });
});
