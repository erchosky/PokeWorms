import { AwardEntry, MatchSummary, TeamState, WormEntity } from './types';

interface TeamCounter {
  damageDealt: number;
  superEffectiveHits: number;
  kos: number;
  drownings: number;
  terrainDestroyed: number;
}

export class MatchStats {
  private teamCounters = new Map<string, TeamCounter>();
  private wormDamageDealt = new Map<string, number>();
  private playerDamageDealt = new Map<string, number>();
  private playerKos = new Map<string, number>();

  initTeams(teams: readonly TeamState[]): void {
    this.teamCounters.clear();
    this.wormDamageDealt.clear();
    this.playerDamageDealt.clear();
    this.playerKos.clear();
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

  recordDamage(
    attackerTeamId: string | undefined,
    attackerWormId: string | undefined,
    defenderTeamId: string,
    amount: number,
    isSuperEffective: boolean,
    attackerOwnerPlayerId?: string,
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
  ): void {
    if (!killerTeamId || killerTeamId === victimTeamId) return;
    const c = this.teamCounters.get(killerTeamId);
    if (c) c.kos += 1;
    if (killerOwnerPlayerId) {
      this.playerKos.set(
        killerOwnerPlayerId,
        (this.playerKos.get(killerOwnerPlayerId) ?? 0) + 1,
      );
    }
  }

  recordDrowning(victimTeamId: string): void {
    const c = this.teamCounters.get(victimTeamId);
    if (c) c.drownings += 1;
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

    // Single pass over worms (fast O(W))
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
          ? `${arch.value.toLocaleString('es-ES')} px`
          : '0 px',
    });

    const survivorSkins = winner
      ? (aliveByTeam.get(winner.id) ?? []).map((w) => ({
          name: w.name,
          skinId: w.skinId,
        }))
      : [];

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
    };
  }
}
