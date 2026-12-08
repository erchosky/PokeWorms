import { POKEMON_SKINS } from '../src/data/pokemonSkins';
import { WEAPONS } from '../src/data/weapons';
import { MatchSummary } from '../src/engine/types';

export const VALID_TELEMETRY_WEAPONS = new Set<string>(WEAPONS.map((w) => w.id));
export const VALID_TELEMETRY_SKINS = new Set<string>(POKEMON_SKINS.map((s) => s.id));

export interface ServerBalanceTelemetrySnapshot {
  matchesReported: number;
  weapons: Record<string, { shots: number; totalDamage: number; kos: number }>;
  skins: Record<string, { picks: number; wins: number; kos: number }>;
}

class BalanceTelemetryStore {
  matchesReported = 0;
  readonly weapons: Record<string, { shots: number; totalDamage: number; kos: number }> =
    Object.create(null);
  readonly skins: Record<string, { picks: number; wins: number; kos: number }> =
    Object.create(null);

  recordFromMatchSummary(summary: MatchSummary | null | undefined): void {
    if (!summary) return;
    let recorded = false;
    if (summary.weaponTelemetry) {
      for (const [wid, st] of Object.entries(summary.weaponTelemetry)) {
        if (!st || !VALID_TELEMETRY_WEAPONS.has(wid)) continue;
        const shots = Math.max(0, Math.min(200, Math.floor(Number(st.uses) || 0)));
        const dmg = Math.max(0, Math.min(5000, Math.floor(Number(st.totalDamage) || 0)));
        const kos = Math.max(0, Math.min(20, Math.floor(Number(st.kos) || 0)));
        if (shots === 0 && dmg === 0 && kos === 0) continue;
        const cur = this.weapons[wid] ?? { shots: 0, totalDamage: 0, kos: 0 };
        cur.shots += shots;
        cur.totalDamage += dmg;
        cur.kos += kos;
        this.weapons[wid] = cur;
        recorded = true;
      }
    }
    if (summary.skinTelemetry) {
      for (const [sid, st] of Object.entries(summary.skinTelemetry)) {
        if (!st || !VALID_TELEMETRY_SKINS.has(sid)) continue;
        const cur = this.skins[sid] ?? { picks: 0, wins: 0, kos: 0 };
        cur.picks += 1;
        if (st.won) cur.wins += 1;
        cur.kos += Math.max(0, Math.min(20, Math.floor(Number(st.kos) || 0)));
        this.skins[sid] = cur;
        recorded = true;
      }
    }
    if (recorded) {
      this.matchesReported += 1;
      this.markDirty();
    }
  }

  // ---- Persistence: totals survive server restarts (saved in SQLite server_meta, debounced) ----
  private persist: ((json: string) => void) | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  attachPersistence(read: () => string | null, write: (json: string) => void): void {
    try {
      const raw = read();
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ServerBalanceTelemetrySnapshot>;
        this.matchesReported = Math.max(this.matchesReported, Number(parsed.matchesReported) || 0);
        for (const [k, v] of Object.entries(parsed.weapons ?? {})) {
          if (VALID_TELEMETRY_WEAPONS.has(k) && v) this.weapons[k] = { shots: +v.shots || 0, totalDamage: +v.totalDamage || 0, kos: +v.kos || 0 };
        }
        for (const [k, v] of Object.entries(parsed.skins ?? {})) {
          if (VALID_TELEMETRY_SKINS.has(k) && v) this.skins[k] = { picks: +v.picks || 0, wins: +v.wins || 0, kos: +v.kos || 0 };
        }
      }
    } catch {
      // Corrupt row: start from zero rather than crash the server
    }
    this.persist = write;
  }

  /** Call after any mutation; writes at most every 5 s. */
  markDirty(): void {
    if (!this.persist || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        this.persist?.(JSON.stringify(this.getSnapshot()));
      } catch {
        // Non-critical
      }
    }, 5000);
    (this.saveTimer as { unref?: () => void }).unref?.();
  }

  getSnapshot(): ServerBalanceTelemetrySnapshot {
    return {
      matchesReported: this.matchesReported,
      weapons: { ...this.weapons },
      skins: { ...this.skins },
    };
  }
}

export const balanceTelemetryStore = new BalanceTelemetryStore();
