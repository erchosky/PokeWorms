import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AccountStore } from '../../server/storage/AccountStore';

describe('full account wipe', () => {
  it('backs up first, deletes every account and its data, and bumps the progress epoch', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-wipe-'));
    const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const a = (await store.register('primero', 'Pikachu!2026', 'Primero', 'pikaworm')).account;
      const b = (await store.register('segundo', 'Pikachu!2026', 'Segundo', 'charizorm')).account;
      store.saveProgress(a.id, { v: 1, keys: { a: 1 } }, 0);
      store.banIp('203.0.113.9', 'test');
      expect(store.getProgressEpoch()).toBe(0);

      const result = store.wipeAllAccounts(1_700_000_000_000);
      expect(result.accountsDeleted).toBe(2);
      expect(result.progressEpoch).toBe(1_700_000_000_000);
      expect(result.backupPath && fs.existsSync(result.backupPath)).toBe(true);
      expect(path.basename(result.backupPath!)).toMatch(/^prewipe-/);

      expect(store.getPublicProfile(a.id)).toBeNull();
      expect(store.getPublicProfile(b.id)).toBeNull();
      expect(store.getProgress(a.id)).toBeNull();
      expect(store.getProgressEpoch()).toBe(1_700_000_000_000);
      // Moderation survives the wipe
      expect(store.listActiveBans().length).toBe(1);
      // Usernames are free again
      const again = await store.register('primero', 'Pikachu!2026', 'Primero', 'pikaworm');
      expect(again.account.username).toBe('primero');

      // The backup still holds the old accounts
      const backup = new AccountStore(result.backupPath!);
      try {
        expect(backup.getPublicProfile(b.id)?.displayName).toBe('Segundo');
      } finally {
        backup.close();
      }

      // The epoch only moves forward, even with a clock behind
      expect(store.wipeAllAccounts(5).progressEpoch).toBe(1_700_000_000_001);
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
