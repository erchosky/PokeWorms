export interface SkillshotAward {
  id:
    | 'long_shot'
    | 'bank_shot'
    | 'double_ko'
    | 'triple_ko'
    | 'ring_out'
    | 'perfect_shot'
    | 'clutch_shot'
    | 'risky_loot';
  labelEs: string;
  labelEn: string;
  xpBonus: number;
  color: string;
}

export interface SerializedSkillshots {
  turnKos: number;
  awardedThisTurn: string[];
  totalBonusXp: number;
  awards: SkillshotAward[];
  creditXp?: boolean;
}

/**
 * Tracks spectacular plays per turn (long-range snipes, bounce bank shots,
 * knockback ring-outs, double/triple KOs, and perfect-charge releases)
 * awarding callouts and bonus Trainer XP.
 */
export class SkillshotTracker {
  private turnKos: number = 0;
  private awardedThisTurn = new Set<string>();
  totalBonusXp: number = 0;
  readonly awards: SkillshotAward[] = [];
  /**
   * Whether awards earned this turn count towards the local player's Trainer XP. AI turns still get
   * the callouts (they are fun to watch) but must never hand the human XP for beating them up.
   */
  private creditXp: boolean = true;

  exportState(): SerializedSkillshots {
    return {
      turnKos: this.turnKos,
      awardedThisTurn: Array.from(this.awardedThisTurn),
      totalBonusXp: this.totalBonusXp,
      awards: this.awards.map((a) => ({ ...a })),
      creditXp: this.creditXp,
    };
  }

  restoreState(saved: SerializedSkillshots | undefined): void {
    if (!saved) return;
    this.turnKos = Number.isFinite(saved.turnKos) ? saved.turnKos : 0;
    this.awardedThisTurn = new Set(Array.isArray(saved.awardedThisTurn) ? saved.awardedThisTurn : []);
    this.totalBonusXp = Number.isFinite(saved.totalBonusXp) ? saved.totalBonusXp : 0;
    this.awards.length = 0;
    if (Array.isArray(saved.awards)) this.awards.push(...saved.awards.map((a) => ({ ...a })));
    this.creditXp = saved.creditXp !== false;
  }

  onTurnStart(creditXp: boolean = true): void {
    this.turnKos = 0;
    this.awardedThisTurn.clear();
    this.creditXp = creditXp;
  }

  /** Damaging an enemy while on the brink (low HP or standing at the water's edge). */
  recordClutchShot(): SkillshotAward | null {
    if (this.awardedThisTurn.has('clutch_shot')) return null;
    this.awardedThisTurn.add('clutch_shot');
    return this.commit({
      id: 'clutch_shot',
      labelEs: '🧊 ¡SANGRE FRÍA! +30 XP',
      labelEn: '🧊 NERVES OF STEEL! +30 XP',
      xpBonus: 30,
      color: '#67E8F9',
    });
  }

  /** Grabbing a crate that landed in a dangerous spot (water's edge or map border). */
  recordRiskyLoot(): SkillshotAward | null {
    if (this.awardedThisTurn.has('risky_loot')) return null;
    this.awardedThisTurn.add('risky_loot');
    return this.commit({
      id: 'risky_loot',
      labelEs: '💰 ¡BOTÍN ARRIESGADO! +25 XP',
      labelEn: '💰 RISKY LOOT! +25 XP',
      xpBonus: 25,
      color: '#FBBF24',
    });
  }

  recordPerfectShot(): SkillshotAward | null {
    if (this.awardedThisTurn.has('perfect_shot')) return null;
    this.awardedThisTurn.add('perfect_shot');
    return this.commit({
      id: 'perfect_shot',
      labelEs: '✨ ¡DISPARO PERFECTO! +15% · +20 XP',
      labelEn: '✨ PERFECT SHOT! +15% · +20 XP',
      xpBonus: 20,
      color: '#FACC15',
    });
  }

  recordImpactShot(distPx: number, bounces: number): SkillshotAward[] {
    const out: SkillshotAward[] = [];
    if (distPx >= 650 && !this.awardedThisTurn.has('long_shot')) {
      this.awardedThisTurn.add('long_shot');
      out.push(
        this.commit({
          id: 'long_shot',
          labelEs: '🎯 ¡FRANCOTIRADOR! +35 XP',
          labelEn: '🎯 LONG-RANGE SNIPE! +35 XP',
          xpBonus: 35,
          color: '#38BDF8',
        }),
      );
    }
    if (bounces >= 1 && !this.awardedThisTurn.has('bank_shot')) {
      this.awardedThisTurn.add('bank_shot');
      out.push(
        this.commit({
          id: 'bank_shot',
          labelEs: '🎱 ¡REBOTE MAESTRO! +30 XP',
          labelEn: '🎱 BANK SHOT! +30 XP',
          xpBonus: 30,
          color: '#A78BFA',
        }),
      );
    }
    return out;
  }

  recordRingOut(): SkillshotAward | null {
    if (this.awardedThisTurn.has('ring_out')) return null;
    this.awardedThisTurn.add('ring_out');
    return this.commit({
      id: 'ring_out',
      labelEs: '🌊 ¡AL AGUA POR EMPUJÓN! +40 XP',
      labelEn: '🌊 RING-OUT SPLASH! +40 XP',
      xpBonus: 40,
      color: '#22D3EE',
    });
  }

  recordEnemyKo(): SkillshotAward | null {
    this.turnKos++;
    if (this.turnKos === 2 && !this.awardedThisTurn.has('double_ko')) {
      this.awardedThisTurn.add('double_ko');
      return this.commit({
        id: 'double_ko',
        labelEs: '🔥 ¡DOBLE K.O.! +50 XP',
        labelEn: '🔥 DOUBLE K.O.! +50 XP',
        xpBonus: 50,
        color: '#F97316',
      });
    }
    if (this.turnKos >= 3 && !this.awardedThisTurn.has('triple_ko')) {
      this.awardedThisTurn.add('triple_ko');
      return this.commit({
        id: 'triple_ko',
        labelEs: '👑 ¡TRIPLE K.O.! +90 XP',
        labelEn: '👑 TRIPLE K.O.! +90 XP',
        xpBonus: 90,
        color: '#F43F5E',
      });
    }
    return null;
  }

  private commit(award: SkillshotAward): SkillshotAward {
    if (this.creditXp) {
      this.totalBonusXp += award.xpBonus;
      this.awards.push(award);
      return award;
    }
    // Not the local player's turn: keep the callout but don't promise XP that won't be credited.
    const stripXp = (label: string) => label.replace(/\s*·?\s*\+\d+ XP$/, '');
    return { ...award, labelEs: stripXp(award.labelEs), labelEn: stripXp(award.labelEn), xpBonus: 0 };
  }
}
