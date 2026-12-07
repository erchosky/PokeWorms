import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Resolves a single consistent server data directory across both dev (`tsx server/index.ts`)
 * and compiled production (`node dist-server/index.mjs`) so SQLite DB, backups, secrets,
 * and security logs always live in the same location (`<projectRoot>/server/data` by default).
 */
export function resolveServerDataDir(): string {
  const envDir = process.env.POKEWORMS_DATA_DIR?.trim();
  if (envDir) return path.resolve(envDir);

  // Walk up from this module to find package.json (works from server/storage/ AND dist-server/)
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      return path.resolve(dir, 'server/data');
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  return path.resolve(process.cwd(), 'server/data');
}
