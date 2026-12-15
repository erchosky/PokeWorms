import { markLocalSaveDirty } from './cloudSave';
import { getSkinById, PokemonSkinId } from './pokemonSkins';
import type { KoLogEntry, MatchConfig } from '../engine/types';

/**
 * Nemesis: the Poké-Worm (vs CPU) or the online player who has knocked you out the most.
 * It is marked in battle, Gloomworm needles you when you meet again, and every KO on it pays
 * revenge XP. Saved per account (cloud save key `pokeworms_nemesis_v1`).
 */

export const NEMESIS_STORAGE_KEY = 'pokeworms_nemesis_v1';

/** KOs suffered before a rival becomes your Nemesis. */
export const NEMESIS_MIN_KOS = 3;
/** Revenge XP per KO on your Nemesis (at most NEMESIS_MAX_REVENGE_PAID per match). */
export const NEMESIS_REVENGE_XP = 40;
export const NEMESIS_MAX_REVENGE_PAID = 2;

export interface NemesisEntry {
  /** Times it knocked out one of your Poké-Worms. */
  kos: number;
  /** Times you knocked it out back. */
  revenge: number;
  name?: string;
}

export interface NemesisSave {
  skins: Record<string, NemesisEntry>;
  players: Record<string, NemesisEntry>;
}

export interface NemesisInfo {
  kind: 'skin' | 'player';
  id: string;
  name: string;
  kos: number;
  revenge: number;
}

function storage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  const g = globalThis as unknown as { localStorage?: Storage };
  return g.localStorage ?? null;
}

function cleanEntries(raw: unknown): Record<string, NemesisEntry> {
  const out: Record<string, NemesisEntry> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const e = v as Partial<NemesisEntry>;
    out[id] = {
      kos: Math.max(0, Math.floor(Number(e.kos) || 0)),
      revenge: Math.max(0, Math.floor(Number(e.revenge) || 0)),
      ...(typeof e.name === 'string' ? { name: e.name.slice(0, 32) } : {}),
    };
  }
  return out;
}

export function loadNemesisSave(): NemesisSave {
  try {
    const raw = storage()?.getItem(NEMESIS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<NemesisSave>) : {};
    return { skins: cleanEntries(parsed.skins), players: cleanEntries(parsed.players) };
  } catch {
    return { skins: {}, players: {} };
  }
}

function saveNemesis(save: NemesisSave): void {
  try {
    storage()?.setItem(NEMESIS_STORAGE_KEY, JSON.stringify(save));
    markLocalSaveDirty();
  } catch {
    // quota / private mode: nemesis is a bonus, never block the result screen
  }
}

/** Current Nemesis: an online player first (a real rival is more personal), else a Poké-Worm. */
export function getNemesis(save: NemesisSave = loadNemesisSave()): NemesisInfo | null {
  const best = (map: Record<string, NemesisEntry>, kind: 'skin' | 'player'): NemesisInfo | null => {
    let top: NemesisInfo | null = null;
    for (const [id, e] of Object.entries(map)) {
      if (e.kos < NEMESIS_MIN_KOS) continue;
      // Revenge cools a rivalry down: two revenge KOs cancel one suffered
      const heat = e.kos - e.revenge * 0.5;
      const topHeat = top ? top.kos - top.revenge * 0.5 : -Infinity;
      if (heat > topHeat) {
        const name = kind === 'skin' ? safeSkinName(id) : (e.name ?? 'Rival');
        top = { kind, id, name, kos: e.kos, revenge: e.revenge };
      }
    }
    return top;
  };
  return best(save.players, 'player') ?? best(save.skins, 'skin');
}

function safeSkinName(id: string): string {
  try {
    return getSkinById(id as PokemonSkinId).name;
  } catch {
    return id;
  }
}

/** Enemy worms in this match that are your Nemesis (by species vs CPU, by owner online). */
export function nemesisTargetsInMatch(
  config: MatchConfig,
  humanTeamId: string | undefined,
  nemesis: NemesisInfo | null = getNemesis(),
): { skinIds: Set<string>; ownerIds: Set<string> } {
  const skinIds = new Set<string>();
  const ownerIds = new Set<string>();
  if (!nemesis || !humanTeamId) return { skinIds, ownerIds };
  for (const t of config.teams) {
    if (t.id === humanTeamId) continue;
    for (const m of t.members) {
      if (nemesis.kind === 'skin' && m.skinId === nemesis.id) skinIds.add(m.skinId);
      if (nemesis.kind === 'player' && m.ownerPlayerId === nemesis.id) ownerIds.add(m.ownerPlayerId);
    }
  }
  return { skinIds, ownerIds };
}

/**
 * Folds a finished match into the record. `mine(team, owner)` says whether a worm was yours.
 * Returns the revenge KOs scored on the Nemesis that stood BEFORE this match (what gets paid).
 */
export function recordNemesisMatch(
  koLog: readonly KoLogEntry[],
  mine: (teamId: string, ownerPlayerId?: string) => boolean,
): { revengeKos: number; nemesisBefore: NemesisInfo | null; nemesisAfter: NemesisInfo | null } {
  const save = loadNemesisSave();
  const before = getNemesis(save);
  let revengeKos = 0;
  for (const ko of koLog) {
    const victimMine = mine(ko.victimTeamId, ko.victimOwnerPlayerId);
    const killerMine = mine(ko.killerTeamId, ko.killerOwnerPlayerId);
    if (victimMine && !killerMine) {
      const s = (save.skins[ko.killerSkinId] ??= { kos: 0, revenge: 0 });
      s.kos += 1;
      if (ko.killerOwnerPlayerId) {
        const p = (save.players[ko.killerOwnerPlayerId] ??= { kos: 0, revenge: 0 });
        p.kos += 1;
        if (ko.killerOwnerName) p.name = ko.killerOwnerName.slice(0, 32);
      }
    } else if (killerMine && !victimMine) {
      if (save.skins[ko.victimSkinId]) save.skins[ko.victimSkinId].revenge += 1;
      if (ko.victimOwnerPlayerId && save.players[ko.victimOwnerPlayerId]) save.players[ko.victimOwnerPlayerId].revenge += 1;
      const onNemesis =
        before &&
        ((before.kind === 'skin' && ko.victimSkinId === before.id) ||
          (before.kind === 'player' && ko.victimOwnerPlayerId === before.id));
      if (onNemesis) revengeKos += 1;
    }
  }
  // Keep the record small: the 40 hottest of each kind
  const trim = (map: Record<string, NemesisEntry>) =>
    Object.fromEntries(Object.entries(map).sort((a, b) => b[1].kos - a[1].kos).slice(0, 40));
  save.skins = trim(save.skins);
  save.players = trim(save.players);
  if (koLog.length > 0) saveNemesis(save);
  return { revengeKos, nemesisBefore: before, nemesisAfter: getNemesis(save) };
}

/** Gloomworm's needle when you meet your Nemesis again. */
export function nemesisTaunt(n: NemesisInfo, rng: () => number = Math.random): string {
  const lines = [
    `Mira quién ha venido: ${n.name}. Te ha mandado a casa ${n.kos} veces. Yo de ti me cambiaría de nombre.`,
    `${n.name} otra vez. ${n.kos} KOs tuyos en su vitrina. Véngate y te pago extra, que hoy estoy generoso.`,
    `Tu Némesis, ${n.name}, ha vuelto. Si le tumbas te doy XP; si no, te hago un vídeo de los mejores momentos.`,
    `Huele a revancha… o a otra humillación con ${n.name}. Yo ya he hecho palomitas.`,
  ];
  return lines[Math.floor(rng() * lines.length) % lines.length];
}
