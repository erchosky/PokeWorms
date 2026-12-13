import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AccountStore } from '../../server/storage/AccountStore';
import { MAX_PROGRESS_BYTES } from '../../server/storage/account/progress';

describe('account cloud save and season badges', () => {
  it('stores the save with revisions and refuses stale writes', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-progress-'));
    const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const { account } = await store.register('guardado', 'Pikachu!2026', 'Guardado', 'pikaworm');
      expect(store.getProgress(account.id)).toBeNull();

      const first = store.saveProgress(account.id, { v: 1, keys: { a: 1 } }, 0);
      expect(first).toMatchObject({ ok: true, revision: 1 });
      // A second device that never synced is told to merge first
      const stale = store.saveProgress(account.id, { v: 1, keys: { b: 2 } }, 0);
      expect(stale).toMatchObject({ ok: false, reason: 'conflict' });
      if (!stale.ok && stale.reason === 'conflict') expect(stale.current.data).toEqual({ v: 1, keys: { a: 1 } });

      expect(store.saveProgress(account.id, { v: 1, keys: { a: 1, b: 2 } }, 1)).toMatchObject({ ok: true, revision: 2 });
      expect(store.getProgress(account.id)?.data).toEqual({ v: 1, keys: { a: 1, b: 2 } });

      expect(store.saveProgress(account.id, [1, 2], 2)).toMatchObject({ ok: false, reason: 'invalid' });
      expect(store.saveProgress(account.id, { big: 'x'.repeat(MAX_PROGRESS_BYTES) }, 2)).toMatchObject({
        ok: false,
        reason: 'too_large',
      });
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps the climbed ranks of a season as badges before the soft reset', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-season-'));
    const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const a = (await store.register('escalador', 'Pikachu!2026', 'Escalador', 'pikaworm')).account;
      const b = (await store.register('turista', 'Pikachu!2026', 'Turista', 'pikaworm')).account;
      store.db.prepare('UPDATE accounts SET elo_1v1 = 1450, wins_1v1 = 20 WHERE id = ?').run(a.id);
      store.db.prepare('UPDATE accounts SET elo_1v1 = 1010, wins_1v1 = 1 WHERE id = ?').run(b.id);

      expect(store.ensureCurrentSeason('S-TEST-NEXT')).toBe(true);
      const badges = store.getSeasonResults(a.id);
      expect(badges).toHaveLength(1);
      expect(badges[0]).toMatchObject({ mode: '1v1', elo: 1450, tierId: 'platinum' });
      // Bronze is where everybody starts: no badge
      expect(store.getSeasonResults(b.id)).toEqual([]);
      // The reset happened after the badge was taken
      expect(store.getPublicProfile(a.id)?.stats1v1.elo).toBeLessThan(1450);
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('rank on the name plate', () => {
  it('accounts at Silver or above carry their tier into the match config; guests and Bronze do not', async () => {
    const { buildTeamMembers } = await import('../../server/rooms/match/teams/members');
    const { SkinPicker } = await import('../../server/rooms/match/teams/skinPicker');
    const { getRankTierForElo } = await import('../../src/net/protocol');
    const base = { skinId: 'pikaworm' as const, teamIndex: 0 as const };
    const members = buildTeamMembers(
      [
        { ...base, playerId: 'a', name: 'Oro', tier: getRankTierForElo(1250), isAccount: true },
        { ...base, playerId: 'b', name: 'Bronce', tier: getRankTierForElo(1000), isAccount: true },
        { ...base, playerId: 'c', name: 'Invitado', tier: getRankTierForElo(1300), isAccount: false },
      ],
      3,
      new SkinPicker(),
      0,
    );
    expect(members.map((m) => m.rankTierId)).toEqual(['gold', undefined, undefined]);
  });
});
