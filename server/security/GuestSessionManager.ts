import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveServerDataDir } from '../storage/dataDir';

function loadOrCreateGuestSecret(): string {
  const fromEnv = process.env.GUEST_TOKEN_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (process.env.VITEST) {
    return crypto.randomBytes(32).toString('hex');
  }
  try {
    const dataDir = resolveServerDataDir();
    const secretFile = path.join(dataDir, '.guest_secret');
    if (fs.existsSync(secretFile)) {
      const stored = fs.readFileSync(secretFile, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(stored)) return stored;
    }
    fs.mkdirSync(dataDir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, `${generated}\n`, { mode: 0o600 });
    return generated;
  } catch (err) {
    console.warn(
      '[GuestSessionManager] No se pudo persistir .guest_secret; usando secreto efímero (los tokens guest expirarán al reiniciar):',
      err instanceof Error ? err.message : String(err),
    );
    return crypto.randomBytes(32).toString('hex');
  }
}

const GUEST_SECRET = loadOrCreateGuestSecret();
const GUEST_ID_RE = /^guest_[a-f0-9]{16}$/;
const GUEST_TTL_MS = 7 * 24 * 60 * 60_000; // 7 days

function signPayload(payload: string): string {
  return crypto
    .createHmac('sha256', GUEST_SECRET)
    .update(payload)
    .digest('hex');
}

export interface GuestSessionPayload {
  playerId: string;
  guestToken: string;
}

class GuestSessionManager {
  private revokedGuests = new Map<string, number>();

  issueGuestSession(): GuestSessionPayload {
    const playerId = `guest_${crypto.randomBytes(8).toString('hex')}`;
    const expSec = Math.floor((Date.now() + GUEST_TTL_MS) / 1000).toString(36);
    const sig = signPayload(`${playerId}.${expSec}`);
    return {
      playerId,
      guestToken: `gst_${playerId}.${expSec}.${sig}`,
    };
  }

  revokeGuest(guestId: string): void {
    this.revokedGuests.set(guestId, Date.now() + GUEST_TTL_MS);
    if (this.revokedGuests.size > 4000) {
      const now = Date.now();
      for (const [k, exp] of this.revokedGuests.entries()) {
        if (exp <= now) this.revokedGuests.delete(k);
      }
    }
  }

  isRevoked(guestId: string): boolean {
    const exp = this.revokedGuests.get(guestId);
    if (!exp) return false;
    if (exp <= Date.now()) {
      this.revokedGuests.delete(guestId);
      return false;
    }
    return true;
  }

  verifyGuestToken(token: unknown): string | null {
    if (typeof token !== 'string' || !token.startsWith('gst_')) return null;
    const parts = token.slice(4).split('.');
    if (parts.length !== 3) return null;

    const [guestId, expSec, providedHex] = parts;
    if (!GUEST_ID_RE.test(guestId) || !/^[a-z0-9]{1,12}$/.test(expSec) || !/^[a-f0-9]{64}$/.test(providedHex)) {
      return null;
    }
    const expMs = parseInt(expSec, 36) * 1000;
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      return null;
    }
    if (this.isRevoked(guestId)) {
      return null;
    }

    const expectedHex = signPayload(`${guestId}.${expSec}`);
    const a = Buffer.from(providedHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    return guestId;
  }
}

export const guestSessionManager = new GuestSessionManager();
