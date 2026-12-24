import { WeaponId } from '../data/weapons';
import {
  AwardEntry,
  BestShotRecord,
  KoLogEntry,
  MatchSummary,
  TeamFeats,
  TeamState,
  WeaponTelemetryEntry,
  WormEntity,
} from './types';

interface TeamCounter {
  damageDealt: number;
  superEffectiveHits: number;
  kos: number;
  drownings: number;
  terrainDestroyed: number;
}

/**
 * Same text as `n.toLocaleString('es-ES')` for whole numbers (dots from five digits on), without
 * Intl: the first locale call of a process loads ICU data, about 7.6 ms on an M5, and it landed in
 * the match's last tick, which the server shares with every other room.
 */
export function formatThousandsEs(n: number): string {
  const digits = String(Math.abs(Math.round(n)));
  const grouped = digits.length < 5 ? digits : digits.replace(/\B(?=(\d{3})+$)/g, '.');
  return n < 0 && digits !== '0' ? `-${grouped}` : grouped;
}

export interface PersistedBalanceTelemetry {
  totalMatches: number;
  /** teamMatches/teamWins: matches in which a team used the weapon at least once, and how many it won. */
  weapons: Record<
    string,
    { uses: number; totalDamage: number; kos: number; teamMatches?: number; teamWins?: number }
  >;
  heldItems?: Record<string, { picks: number; wins: number; kos: number }>;
  skins: Record<
    string,
    { matches: number; wins: number; kos: number; totalDamage: number; bestShot: number }
  >;
}

const NO_FEATS: TeamFeats = { multiKo: 0, focusSash: 0, tombstoneKos: 0, combos: 0 };

const TELEMETRY_STORAGE_KEY = 'pokeworms_balance_telemetry_v1';

export function loadBalanceTelemetry(): PersistedBalanceTelemetry {
  try {
    if (typeof localStorage === 'undefined') {
      return { totalMatches: 0, weapons: {}, skins: {} };
    }
    const raw = localStorage.getItem(TELEMETRY_STORAGE_KEY);
    if (!raw) return { totalMatches: 0, weapons: {}, skins: {} };
    const parsed = JSON.parse(raw) as PersistedBalanceTelemetry;
    return {
      totalMatches: Number(parsed.totalMatches) || 0,
      weapons: parsed.weapons ?? {},
      skins: parsed.skins ?? {},
      heldItems: parsed.heldItems ?? {},
    };
  } catch {
    return { totalMatches: 0, weapons: {}, skins: {} };
  }
}

export function saveBalanceTelemetry(summary: MatchSummary): PersistedBalanceTelemetry {
  const data = loadBalanceTelemetry();
  data.totalMatches += 1;
  if (summary.weaponTelemetry) {
    for (const [wid, entry] of Object.entries(summary.weaponTelemetry)) {
      if (!entry) continue;
      const cur = data.weapons[wid] ?? { uses: 0, totalDamage: 0, kos: 0 };
      cur.uses += entry.uses;
      cur.totalDamage += entry.totalDamage;
      cur.kos += entry.kos;
      data.weapons[wid] = cur;
    }
  }
  if (summary.teamWeaponUses) {
    for (const [teamId, uses] of Object.entries(summary.teamWeaponUses)) {
      const won = !summary.isDraw && summary.winnerTeamId === teamId;
      for (const [wid, count] of Object.entries(uses)) {
        if (!count) continue;
        const cur = data.weapons[wid] ?? { uses: 0, totalDamage: 0, kos: 0 };
        cur.teamMatches = (cur.teamMatches ?? 0) + 1;
        if (won) cur.teamWins = (cur.teamWins ?? 0) + 1;
        data.weapons[wid] = cur;
      }
    }
  }
  if (summary.heldItemTelemetry) {
    const items = (data.heldItems ??= {});
    for (const [itemId, e] of Object.entries(summary.heldItemTelemetry)) {
      const cur = items[itemId] ?? { picks: 0, wins: 0, kos: 0 };
      cur.picks += e.picks;
      cur.wins += e.wins;
      cur.kos += e.kos;
      items[itemId] = cur;
    }
  }
  if (summary.skinTelemetry) {
    for (const [skinId, s] of Object.entries(summary.skinTelemetry)) {
      const cur = data.skins[skinId] ?? {
        matches: 0,
        wins: 0,
        kos: 0,
        totalDamage: 0,
        bestShot: 0,
      };
      cur.matches += 1;
      if (s.won) cur.wins += 1;
      cur.kos += s.kos;
      cur.totalDamage += s.damage;
      if (s.bestShot > cur.bestShot) cur.bestShot = s.bestShot;
      data.skins[skinId] = cur;
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota errors
  }
  return data;
}

export interface SerializedMatchStats {
  teamCounters: Record<string, TeamCounter>;
  wormDamageDealt: Record<string, number>;
  wormKos: Record<string, number>;
  wormBestShot: Record<string, number>;
  playerDamageDealt: Record<string, number>;
  playerKos: Record<string, number>;
  weaponTelemetry: Record<string, WeaponTelemetryEntry>;
  teamWeaponUses?: Record<string, Record<string, number>>;
  wormShots?: Record<string, number>;
  bestShot: BestShotRecord | null;
  finalKillShot: BestShotRecord | null;
  humanMovedThisMatch: boolean;
  maxDrownedInOneTurn: number;
  drownedThisTurn: number;
  tombstoneKills: number;
  focusSashSaves: number;
  teamFeats?: Record<string, TeamFeats>;
  koLog?: KoLogEntry[];
  hpTimeline?: { turn: number; teamHps: Record<string, number> }[];
}

export class MatchStats {
  private teamCounters = new Map<string, TeamCounter>();
  private wormDamageDealt = new Map<string, number>();
  private wormKos = new Map<string, number>();
  private wormBestShot = new Map<string, number>();
  private playerDamageDealt = new Map<string, number>();
  private playerKos = new Map<string, number>();
  private weaponTelemetry = new Map<WeaponId, WeaponTelemetryEntry>();
  /** teamId -> weaponId -> shots fired (lets the victory screen and achievements tell teams apart). */
  private teamWeaponUses = new Map<string, Map<string, number>>();
  private wormShots = new Map<string, number>();

  bestShot: BestShotRecord | null = null;
  finalKillShot: BestShotRecord | null = null;
  humanMovedThisMatch: boolean = false;
  /** Owners of human worms the CPU played a turn for (online AFK / disconnect cover). */
  readonly cpuCoveredOwners = new Set<string>();
  maxDrownedInOneTurn: number = 0;
  private drownedThisTurn: number = 0;
  tombstoneKills: number = 0;
  focusSashSaves: number = 0;
  private teamFeats = new Map<string, TeamFeats>();
  koLog: KoLogEntry[] = [];
  hpTimeline: { turn: number; teamHps: Record<string, number> }[] = [];

  initTeams(teams: readonly TeamState[]): void {
    this.teamCounters.clear();
    this.wormDamageDealt.clear();
    this.wormKos.clear();
    this.wormBestShot.clear();
    this.playerDamageDealt.clear();
    this.playerKos.clear();
    this.weaponTelemetry.clear();
    this.teamWeaponUses.clear();
    this.wormShots.clear();
    this.bestShot = null;
    this.finalKillShot = null;
    this.humanMovedThisMatch = false;
    this.cpuCoveredOwners.clear();
    this.maxDrownedInOneTurn = 0;
    this.drownedThisTurn = 0;
    this.tombstoneKills = 0;
    this.focusSashSaves = 0;
    this.teamFeats.clear();
    this.koLog = [];
    this.hpTimeline = [];

    for (let i = 0; i < teams.length; i++) {
      this.teamCounters.set(teams[i].id, {
        damageDealt: 0,
        superEffectiveHits: 0,
        kos: 0,
        drownings: 0,
        terrainDestroyed: 0,
      });
    }
  }

  exportState(): SerializedMatchStats {
    const teamCounters: Record<string, TeamCounter> = {};
    for (const [k, v] of this.teamCounters.entries()) teamCounters[k] = { ...v };
    const wormDamageDealt: Record<string, number> = {};
    for (const [k, v] of this.wormDamageDealt.entries()) wormDamageDealt[k] = v;
    const wormKos: Record<string, number> = {};
    for (const [k, v] of this.wormKos.entries()) wormKos[k] = v;
    const wormBestShot: Record<string, number> = {};
    for (const [k, v] of this.wormBestShot.entries()) wormBestShot[k] = v;
    const playerDamageDealt: Record<string, number> = {};
    for (const [k, v] of this.playerDamageDealt.entries()) playerDamageDealt[k] = v;
    const playerKos: Record<string, number> = {};
    for (const [k, v] of this.playerKos.entries()) playerKos[k] = v;
    const weaponTelemetry: Record<string, WeaponTelemetryEntry> = {};
    for (const [k, v] of this.weaponTelemetry.entries()) weaponTelemetry[k] = { ...v };
    const teamWeaponUses: Record<string, Record<string, number>> = {};
    for (const [tid, m] of this.teamWeaponUses.entries()) teamWeaponUses[tid] = Object.fromEntries(m);
    const wormShots: Record<string, number> = Object.fromEntries(this.wormShots);
    return {
      teamCounters,
      teamWeaponUses,
      wormShots,
      wormDamageDealt,
      wormKos,
      wormBestShot,
      playerDamageDealt,
      playerKos,
      weaponTelemetry,
      bestShot: this.bestShot ? { ...this.bestShot } : null,
      finalKillShot: this.finalKillShot ? { ...this.finalKillShot } : null,
      humanMovedThisMatch: this.humanMovedThisMatch,
      maxDrownedInOneTurn: this.maxDrownedInOneTurn,
      drownedThisTurn: this.drownedThisTurn,
      tombstoneKills: this.tombstoneKills,
      focusSashSaves: this.focusSashSaves,
      teamFeats: this.exportFeats(),
      koLog: this.koLog.map((e) => ({ ...e })),
      hpTimeline: this.hpTimeline.map((e) => ({ turn: e.turn, teamHps: { ...e.teamHps } })),
    };
  }

  restoreState(saved: SerializedMatchStats | undefined): void {
    if (!saved) return;
    this.teamCounters.clear();
    for (const [k, v] of Object.entries(saved.teamCounters ?? {})) {
      this.teamCounters.set(k, { ...v });
    }
    this.wormDamageDealt.clear();
    for (const [k, v] of Object.entries(saved.wormDamageDealt ?? {})) {
      this.wormDamageDealt.set(k, v);
    }
    this.wormKos.clear();
    for (const [k, v] of Object.entries(saved.wormKos ?? {})) {
      this.wormKos.set(k, v);
    }
    this.wormBestShot.clear();
    for (const [k, v] of Object.entries(saved.wormBestShot ?? {})) {
      this.wormBestShot.set(k, v);
    }
    this.playerDamageDealt.clear();
    for (const [k, v] of Object.entries(saved.playerDamageDealt ?? {})) {
      this.playerDamageDealt.set(k, v);
    }
    this.playerKos.clear();
    for (const [k, v] of Object.entries(saved.playerKos ?? {})) {
      this.playerKos.set(k, v);
    }
    this.weaponTelemetry.clear();
    for (const [k, v] of Object.entries(saved.weaponTelemetry ?? {})) {
      this.weaponTelemetry.set(k as WeaponId, { ...v });
    }
    this.teamWeaponUses.clear();
    for (const [tid, uses] of Object.entries(saved.teamWeaponUses ?? {})) {
      this.teamWeaponUses.set(tid, new Map(Object.entries(uses ?? {})));
    }
    this.wormShots.clear();
    for (const [k, v] of Object.entries(saved.wormShots ?? {})) this.wormShots.set(k, Number(v) || 0);
    this.bestShot = saved.bestShot ? { ...saved.bestShot } : null;
    this.finalKillShot = saved.finalKillShot ? { ...saved.finalKillShot } : null;
    this.humanMovedThisMatch = Boolean(saved.humanMovedThisMatch);
    this.maxDrownedInOneTurn = Number(saved.maxDrownedInOneTurn) || 0;
    this.drownedThisTurn = Number(saved.drownedThisTurn) || 0;
    this.tombstoneKills = Number(saved.tombstoneKills) || 0;
    this.focusSashSaves = Number(saved.focusSashSaves) || 0;
    this.teamFeats = new Map(Object.entries(saved.teamFeats ?? {}).map(([id, f]) => [id, { ...NO_FEATS, ...f }]));
    this.koLog = Array.isArray(saved.koLog) ? saved.koLog.map((e) => ({ ...e })) : [];
    this.hpTimeline = Array.isArray(saved.hpTimeline)
      ? saved.hpTimeline.map((e) => ({ turn: e.turn, teamHps: { ...e.teamHps } }))
      : [];
  }

  recordTurnHpSnapshot(turn: number, teams: readonly TeamState[], worms: readonly WormEntity[]): void {
    const teamHps: Record<string, number> = {};
    for (const t of teams) teamHps[t.id] = 0;
    for (const w of worms) {
      if (w.alive && w.hp > 0) {
        teamHps[w.teamId] = (teamHps[w.teamId] ?? 0) + Math.round(w.hp);
      }
    }
    const last = this.hpTimeline[this.hpTimeline.length - 1];
    if (last && last.turn === turn) {
      last.teamHps = teamHps;
    } else {
      this.hpTimeline.push({ turn, teamHps });
    }
  }

  recordFeat(teamId: string, feat: keyof TeamFeats, count: number = 1): void {
    const feats = this.teamFeats.get(teamId) ?? { ...NO_FEATS };
    feats[feat] += count;
    this.teamFeats.set(teamId, feats);
  }

  private exportFeats(): Record<string, TeamFeats> {
    return Object.fromEntries([...this.teamFeats].map(([id, f]) => [id, { ...f }]));
  }

  onNewTurn(): void {
    this.drownedThisTurn = 0;
  }

  weaponUsesByTeam(teamId: string, weaponId: WeaponId): number {
    return this.teamWeaponUses.get(teamId)?.get(weaponId) ?? 0;
  }

  recordWeaponUse(weaponId: WeaponId, teamId?: string, wormId?: string): void {
    const entry = this.weaponTelemetry.get(weaponId) ?? { uses: 0, totalDamage: 0, kos: 0 };
    entry.uses += 1;
    this.weaponTelemetry.set(weaponId, entry);
    if (teamId) {
      const m = this.teamWeaponUses.get(teamId) ?? new Map<string, number>();
      m.set(weaponId, (m.get(weaponId) ?? 0) + 1);
      this.teamWeaponUses.set(teamId, m);
    }
    if (wormId) this.wormShots.set(wormId, (this.wormShots.get(wormId) ?? 0) + 1);
  }

  recordShotHighlight(record: BestShotRecord, isFinalKill: boolean = false): void {
    if (
      !this.bestShot ||
      record.damage + record.kills * 35 > this.bestShot.damage + this.bestShot.kills * 35
    ) {
      this.bestShot = { ...record };
    }
    if (isFinalKill) {
      this.finalKillShot = { ...record };
    }
  }

  recordDamage(
    attackerTeamId: string | undefined,
    attackerWormId: string | undefined,
    defenderTeamId: string,
    amount: number,
    isSuperEffective: boolean,
    attackerOwnerPlayerId?: string,
    weaponId?: WeaponId,
  ): void {
    if (!attackerTeamId || !Number.isFinite(amount) || amount <= 0) return;
    if (attackerTeamId === defenderTeamId) return;
    const c = this.teamCounters.get(attackerTeamId);
    if (c) {
      c.damageDealt += amount;
      if (isSuperEffective) c.superEffectiveHits += 1;
    }
    if (attackerWormId) {
      this.wormDamageDealt.set(
        attackerWormId,
        (this.wormDamageDealt.get(attackerWormId) ?? 0) + amount,
      );
      const prev = this.wormBestShot.get(attackerWormId) ?? 0;
      if (amount > prev) this.wormBestShot.set(attackerWormId, amount);
    }
    if (weaponId) {
      const wt = this.weaponTelemetry.get(weaponId) ?? { uses: 0, totalDamage: 0, kos: 0 };
      wt.totalDamage += amount;
      this.weaponTelemetry.set(weaponId, wt);
    }
    if (attackerOwnerPlayerId) {
      this.playerDamageDealt.set(
        attackerOwnerPlayerId,
        (this.playerDamageDealt.get(attackerOwnerPlayerId) ?? 0) + amount,
      );
    }
  }

  recordKO(
    killerTeamId: string | undefined,
    victimTeamId: string,
    killerOwnerPlayerId?: string,
    killerWormId?: string,
    weaponId?: WeaponId,
  ): void {
    if (!killerTeamId || killerTeamId === victimTeamId) return;
    const c = this.teamCounters.get(killerTeamId);
    if (c) c.kos += 1;
    if (killerWormId) {
      this.wormKos.set(killerWormId, (this.wormKos.get(killerWormId) ?? 0) + 1);
    }
    if (weaponId) {
      const wt = this.weaponTelemetry.get(weaponId) ?? { uses: 0, totalDamage: 0, kos: 0 };
      wt.kos += 1;
      this.weaponTelemetry.set(weaponId, wt);
    }
    if (killerOwnerPlayerId) {
      this.playerKos.set(
        killerOwnerPlayerId,
        (this.playerKos.get(killerOwnerPlayerId) ?? 0) + 1,
      );
    }
  }

  /** Who knocked out whom (enemy KOs only; capped so a save never grows without bound). */
  recordKoEvent(entry: KoLogEntry): void {
    if (entry.killerTeamId === entry.victimTeamId || this.koLog.length >= 64) return;
    this.koLog.push({ ...entry });
  }

  recordDrowning(victimTeamId: string): void {
    const c = this.teamCounters.get(victimTeamId);
    if (c) c.drownings += 1;
    this.drownedThisTurn += 1;
    if (this.drownedThisTurn > this.maxDrownedInOneTurn) {
      this.maxDrownedInOneTurn = this.drownedThisTurn;
    }
  }

  recordTerrainDestroyed(teamId: string | undefined, pixels: number): void {
    if (!teamId || pixels <= 0) return;
    const c = this.teamCounters.get(teamId);
    if (c) c.terrainDestroyed += pixels;
  }

  buildSummary(
    teams: readonly TeamState[],
    worms: readonly WormEntity[],
    totalTurns: number,
  ): MatchSummary {
    const teamColorById = new Map<string, string>();
    const aliveByTeam = new Map<string, WormEntity[]>();
    for (let i = 0; i < teams.length; i++) {
      const t = teams[i];
      teamColorById.set(t.id, t.color);
      aliveByTeam.set(t.id, []);
    }

    const playerStats: Record<string, { damageDealt: number; kos: number }> = {};
    for (let i = 0; i < worms.length; i++) {
      const w = worms[i];
      if (w.alive && w.hp > 0) {
        aliveByTeam.get(w.teamId)?.push(w);
      }
      if (w.ownerPlayerId && !playerStats[w.ownerPlayerId]) {
        playerStats[w.ownerPlayerId] = {
          damageDealt: Math.round(this.playerDamageDealt.get(w.ownerPlayerId) ?? 0),
          kos: this.playerKos.get(w.ownerPlayerId) ?? 0,
        };
      }
    }

    const survivingTeams: TeamState[] = [];
    for (let i = 0; i < teams.length; i++) {
      const t = teams[i];
      if ((aliveByTeam.get(t.id)?.length ?? 0) > 0) {
        survivingTeams.push(t);
      }
    }

    const isDraw = survivingTeams.length !== 1;
    const winner = survivingTeams.length === 1 ? survivingTeams[0] : null;

    const teamStats = teams.map((t) => {
      const c = this.teamCounters.get(t.id) ?? {
        damageDealt: 0,
        superEffectiveHits: 0,
        kos: 0,
        drownings: 0,
        terrainDestroyed: 0,
      };
      return {
        teamId: t.id,
        teamName: t.name,
        color: t.color,
        aliveWorms: aliveByTeam.get(t.id)?.length ?? 0,
        totalDamageDealt: c.damageDealt,
        superEffectiveHits: c.superEffectiveHits,
        kos: c.kos,
        drownings: c.drownings,
        terrainDestroyed: c.terrainDestroyed,
      };
    });

    const pickLeader = <T extends { color: string; label: string }>(
      items: T[],
      getVal: (item: T) => number,
    ): { winnerName: string; teamColor: string; value: number } => {
      let maxVal = 0;
      for (let i = 0; i < items.length; i++) {
        const v = getVal(items[i]);
        if (v > maxVal) maxVal = v;
      }
      if (maxVal <= 0) {
        return { winnerName: 'Desierto', teamColor: '#94A3B8', value: 0 };
      }
      const tied: T[] = [];
      for (let i = 0; i < items.length; i++) {
        if (getVal(items[i]) === maxVal) tied.push(items[i]);
      }
      if (tied.length === 1) {
        return {
          winnerName: tied[0].label,
          teamColor: tied[0].color,
          value: maxVal,
        };
      }
      return {
        winnerName: `Empate (${tied.map((x) => x.label).join(' & ')})`,
        teamColor: '#FACC15',
        value: maxVal,
      };
    };

    const awards: AwardEntry[] = [];

    const wormEntries = worms.map((w) => ({
      label: w.name,
      color: teamColorById.get(w.teamId) ?? '#FACC15',
      val: this.wormDamageDealt.get(w.id) ?? 0,
    }));
    const mvp = pickLeader(wormEntries, (x) => x.val);
    awards.push({
      title: 'MVP Destructor',
      subtitle: 'Mayor daño total infligido',
      winnerName: mvp.winnerName,
      teamColor: mvp.teamColor,
      valueLabel: mvp.value > 0 ? `${mvp.value} HP` : 'Sin daño',
    });

    const teamEntries = teamStats.map((t) => ({
      label: t.teamName,
      color: t.color,
      stats: t,
    }));

    const bio = pickLeader(teamEntries, (x) => x.stats.superEffectiveHits);
    awards.push({
      title: 'Biólogo Experto',
      subtitle: 'Más golpes súper eficaces',
      winnerName: bio.winnerName,
      teamColor: bio.teamColor,
      valueLabel: bio.value > 0 ? `${bio.value} impactos` : 'Ninguno',
    });

    const swimmer = pickLeader(teamEntries, (x) => x.stats.drownings);
    awards.push({
      title: 'Mejor Nadador',
      subtitle: 'Más chapuzones involuntarios',
      winnerName: swimmer.winnerName,
      teamColor: swimmer.teamColor,
      valueLabel: swimmer.value > 0 ? `${swimmer.value} KOs líquidos` : 'Secos',
    });

    const arch = pickLeader(teamEntries, (x) => x.stats.terrainDestroyed);
    awards.push({
      title: 'Arquitecto Inverso',
      subtitle: 'Más píxeles de mapa pulverizados',
      winnerName: arch.winnerName,
      teamColor: arch.teamColor,
      valueLabel:
        arch.value > 0
          ? `${formatThousandsEs(arch.value)} px`
          : '0 px',
    });

    const survivorSkins = winner
      ? (aliveByTeam.get(winner.id) ?? []).map((w) => ({
          name: w.name,
          skinId: w.skinId,
        }))
      : [];

    const weaponTelemetryObj: Partial<Record<WeaponId, WeaponTelemetryEntry>> = {};
    for (const [wid, entry] of this.weaponTelemetry.entries()) {
      weaponTelemetryObj[wid] = { ...entry };
    }

    const skinTelemetry: Record<
      string,
      { damage: number; kos: number; survived: boolean; won: boolean; bestShot: number }
    > = {};
    for (let i = 0; i < worms.length; i++) {
      const w = worms[i];
      const existing = skinTelemetry[w.skinId] ?? {
        damage: 0,
        kos: 0,
        survived: false,
        won: false,
        bestShot: 0,
      };
      existing.damage += this.wormDamageDealt.get(w.id) ?? 0;
      existing.kos += this.wormKos.get(w.id) ?? 0;
      existing.survived = existing.survived || (w.alive && w.hp > 0);
      existing.won = existing.won || (winner !== null && w.teamId === winner.id);
      const bShot = this.wormBestShot.get(w.id) ?? 0;
      if (bShot > existing.bestShot) existing.bestShot = bShot;
      skinTelemetry[w.skinId] = existing;
    }

    const heldItemTelemetry: Record<string, { picks: number; wins: number; kos: number }> = {};
    for (let i = 0; i < worms.length; i++) {
      const w = worms[i];
      if (!w.heldItem || w.heldItem === 'none') continue;
      const cur = heldItemTelemetry[w.heldItem] ?? { picks: 0, wins: 0, kos: 0 };
      cur.picks += 1;
      if (winner !== null && w.teamId === winner.id) cur.wins += 1;
      cur.kos += this.wormKos.get(w.id) ?? 0;
      heldItemTelemetry[w.heldItem] = cur;
    }

    const teamWeaponUses: Record<string, Record<string, number>> = {};
    for (const t of teams) teamWeaponUses[t.id] = Object.fromEntries(this.teamWeaponUses.get(t.id) ?? []);
    const wormStats = worms.map((w) => ({
      wormId: w.id,
      name: w.name,
      skinId: w.skinId,
      teamId: w.teamId,
      alive: w.alive && w.hp > 0,
      hpLeft: w.alive ? Math.max(0, Math.round(w.hp)) : 0,
      damageDealt: Math.round(this.wormDamageDealt.get(w.id) ?? 0),
      kos: this.wormKos.get(w.id) ?? 0,
      shots: this.wormShots.get(w.id) ?? 0,
      bestShot: Math.round(this.wormBestShot.get(w.id) ?? 0),
      signatureUsed: Boolean(w.signatureUsed),
      ownerPlayerId: w.ownerPlayerId,
      ownerName: w.ownerName,
    }));

    return {
      winnerTeamId: winner?.id ?? null,
      winnerTeamName: winner?.name ?? null,
      winnerColor: winner?.color ?? null,
      isDraw,
      totalTurns,
      teamStats,
      survivorSkins,
      awards,
      playerStats,
      bestShot: this.bestShot,
      finalKillShot: this.finalKillShot,
      weaponTelemetry: weaponTelemetryObj,
      teamWeaponUses,
      wormStats,
      skinTelemetry,
      heldItemTelemetry,
      humanMovedThisMatch: this.humanMovedThisMatch,
      ...(this.cpuCoveredOwners.size > 0 ? { cpuCoveredPlayerIds: [...this.cpuCoveredOwners] } : {}),
      maxDrownedInOneTurn: this.maxDrownedInOneTurn,
      tombstoneKills: this.tombstoneKills,
      focusSashSaves: this.focusSashSaves,
      teamFeats: this.exportFeats(),
      koLog: this.koLog.map((e) => ({ ...e })),
      hpTimeline: this.hpTimeline.map((e) => ({ turn: e.turn, teamHps: { ...e.teamHps } })),
    };
  }
}
