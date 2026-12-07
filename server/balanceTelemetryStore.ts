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
    }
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
