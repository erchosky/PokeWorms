import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validatePasswordStrength } from '../../server/security/textSanitizer';
import { AccountStore } from '../../server/storage/AccountStore';
import { SAFETY_SUDDEN_DEATH_ROUND, TurnMachine } from '../../src/engine/TurnMachine';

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
  it('the daily inactivity sweep charges each idle week once (-10 ELO), not again every day', async () => {
    await withStore(async (store, [red]) => {
      const DAY = 24 * 60 * 60_000;
      const start = Date.UTC(2026, 0, 1);
      store.stmt('UPDATE accounts SET elo_1v1 = 1700, elo_4v4 = 1400, last_seen_at = ? WHERE id = ?').run(start, red);
      const eloAt: Record<number, number> = {};
      for (let day = 1; day <= 60; day++) {
        store.applyInactivityDecaySweep(start + day * DAY);
        eloAt[day] = (store.stmt('SELECT elo_1v1 FROM accounts WHERE id = ?').get(red) as { elo_1v1: number }).elo_1v1;
      }
      expect(eloAt[27]).toBe(1700); // grace period + first incomplete week
      expect(eloAt[28]).toBe(1690);
      expect(eloAt[35]).toBe(1680);
      expect(eloAt[42]).toBe(1670);
      expect(eloAt[60]).toBe(1650);
      // Below 1500 is never touched
      const elo4 = (store.stmt('SELECT elo_4v4 FROM accounts WHERE id = ?').get(red) as { elo_4v4: number }).elo_4v4;
      expect(elo4).toBe(1400);
    });
  });

  it('a player who comes back starts a fresh grace period after a sweep', async () => {
    await withStore(async (store, [red]) => {
      const DAY = 24 * 60 * 60_000;
      const start = Date.UTC(2026, 0, 1);
      store.stmt('UPDATE accounts SET elo_1v1 = 1700, last_seen_at = ? WHERE id = ?').run(start, red);
      store.applyInactivityDecaySweep(start + 30 * DAY); // -10
      // Plays again on day 31, then disappears: the next charge is 28 days later
      store.stmt('UPDATE accounts SET last_seen_at = ? WHERE id = ?').run(start + 31 * DAY, red);
      for (let day = 32; day <= 58; day++) store.applyInactivityDecaySweep(start + day * DAY);
      const elo = () => (store.stmt('SELECT elo_1v1 FROM accounts WHERE id = ?').get(red) as { elo_1v1: number }).elo_1v1;
      expect(elo()).toBe(1690);
      store.applyInactivityDecaySweep(start + 59 * DAY);
      expect(elo()).toBe(1680);
    });
  });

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
