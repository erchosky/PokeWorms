import { getSkinById, PokemonRole, PokemonSkinId } from './pokemonSkins';

/**
 * Signature moves: one per Poké-Worm, one charge per match.
 *
 * Design rules (why they are per role and not 42 one-offs):
 * - Each one must change what you DO this turn, not just add damage. A Tank walks to the cliff edge,
 *   an Agile dives in and escapes, an Artillery takes the cross-map shot it would never risk with wind,
 *   a Brawler goes for the ring-out, a Support groups the team up, a Hybrid picks the weapon it
 *   normally could not use against that target.
 * - The role is the verb (6 readable rules a player learns once); the species gives it its own name,
 *   so swapping creature still swaps how you play, and the Pokédex reads as 42 signatures.
 * - Everything reuses existing simulation hooks (knockback, wind, retreat time, heal, type chart), so
 *   it is deterministic, replays, saves and syncs online like any other worm state.
 * - Instant moves (Baluarte, Pulso Vital) do not end the turn: you still move and attack. Armed moves
 *   last until the end of this turn and shape the attack you make next.
 */

export type SignatureKind = 'bulwark' | 'hit_and_run' | 'hawk_eye' | 'fury' | 'vital_pulse' | 'adapt';

export interface SignatureMoveDef {
  kind: SignatureKind;
  /** Generic name of the role verb. */
  verb: string;
  emoji: string;
  color: string;
  /** Activates on the spot (true) or arms the next attack of this turn (false). */
  instant: boolean;
  description: string;
}

export const SIGNATURE_BY_KIND: Record<SignatureKind, SignatureMoveDef> = {
  bulwark: {
    kind: 'bulwark',
    verb: 'Baluarte',
    emoji: '🛡️',
    color: '#94A3B8',
    instant: true,
    description: 'Hasta tu próximo turno no te empujan las explosiones ni los golpes y recibes -30% de daño. No gasta el turno.',
  },
  hit_and_run: {
    kind: 'hit_and_run',
    verb: 'Golpe y Fuga',
    emoji: '💨',
    color: '#FACC15',
    instant: false,
    description: 'Tras atacar este turno tienes 8 s de retirada (en vez de 3) con la energía llena.',
  },
  hawk_eye: {
    kind: 'hawk_eye',
    verb: 'Ojo de Halcón',
    emoji: '🎯',
    color: '#A855F7',
    instant: false,
    description: 'Tu próximo disparo de este turno ignora el viento y ves su trayectoria completa al cargar (también con niebla).',
  },
  fury: {
    kind: 'fury',
    verb: 'Furia',
    emoji: '💢',
    color: '#EF4444',
    instant: false,
    description: 'Tu próximo ataque de este turno empuja ×1,8: ideal para mandar a alguien al agua.',
  },
  vital_pulse: {
    kind: 'vital_pulse',
    verb: 'Pulso Vital',
    emoji: '💚',
    color: '#22C55E',
    instant: true,
    description: 'Tú y los aliados a menos de 220 px recuperáis 25 HP y os curáis de estados. No gasta el turno.',
  },
  adapt: {
    kind: 'adapt',
    verb: 'Adaptación',
    emoji: '🔄',
    color: '#F97316',
    instant: false,
    description: 'Tu próximo ataque de este turno usa tu tipo o el del arma, el que sea más eficaz contra cada objetivo.',
  },
};

export const ROLE_SIGNATURE: Record<PokemonRole, SignatureKind> = {
  tank: 'bulwark',
  agile: 'hit_and_run',
  artillery: 'hawk_eye',
  brawler: 'fury',
  support: 'vital_pulse',
  hybrid: 'adapt',
};

/** Each species' own name for its role's signature. */
const SPECIES_SIGNATURE_NAMES: Record<PokemonSkinId, string> = {
  charizorm: 'Llama Adaptativa',
  blastworm: 'Mira Hidrocañón',
  venuworm: 'Aroma Vital',
  pikaworm: 'Voltio y Fuga',
  gengworm: 'Sombra Fugaz',
  snorworm: 'Siesta Inamovible',
  machworm: 'Cabezazo Furioso',
  mewtworm: 'Visión Psíquica',
  tyranworm: 'Coraza Roca',
  dragoworm: 'Escamas Adaptativas',
  alakaworm: 'Cuchara Certera',
  amphaworm: 'Faro Guía',
  arcaworm: 'Velocidad Extrema',
  blaziworm: 'Patada Ígnea',
  celeworm: 'Brote del Tiempo',
  cerulworm: 'Rencor Desatado',
  chandelworm: 'Llama Rastreadora',
  corvikworm: 'Plumaje de Acero',
  eeveeworm: 'Evolución Instantánea',
  flygaworm: 'Vuelo Rasante',
  gardeworm: 'Abrazo Psíquico',
  gompworm: 'Embestida Dragón',
  greniworm: 'Shuriken y Humo',
  gyaraworm: 'Furia Marina',
  incineworm: 'Llave Infernal',
  jigglyworm: 'Nana Reparadora',
  lucaworm: 'Aura Adaptativa',
  metaworm: 'Bloque Metálico',
  mimiworm: 'Disfraz Cambiante',
  onixworm: 'Cuerpo Roca',
  psyduworm: 'Jaqueca Sanadora',
  rayquaworm: 'Ojo del Cielo',
  sceptiworm: 'Hoja y Fuga',
  scizoworm: 'Tijera Furia',
  serpeworm: 'Deslizamiento',
  sylveworm: 'Lazo Curativo',
  togeworm: 'Huevo de la Suerte',
  torterworm: 'Bosque Fortaleza',
  typhworm: 'Erupción Guiada',
  zapworm: 'Radar Trueno',
  ludicoworm: 'Ritmo Lluvioso',
  gloomworm: 'Ojo del Maestro',
};

export interface SkinSignature extends SignatureMoveDef {
  /** The species' own name for it. */
  name: string;
}

export function getSignatureKindForSkin(skinId: PokemonSkinId): SignatureKind {
  return ROLE_SIGNATURE[getSkinById(skinId).role] ?? 'adapt';
}

export function getSignatureForSkin(skinId: PokemonSkinId): SkinSignature {
  const def = SIGNATURE_BY_KIND[getSignatureKindForSkin(skinId)];
  return { ...def, name: SPECIES_SIGNATURE_NAMES[skinId] ?? def.verb };
}

/** Tuning shared by the engine, the AI and the UI text. */
export const SIGNATURE_TUNING = {
  bulwarkDamageTaken: 0.7,
  furyKnockback: 1.8,
  hitAndRunRetreat: 8,
  vitalPulseRadius: 220,
  vitalPulseHeal: 25,
} as const;
