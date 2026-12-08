import { EngineEvent, MatchConfig } from '../engine/types';
import { getSkinById, POKEMON_SKINS, PokemonSkinId } from './pokemonSkins';
import { WeaponId } from './weapons';

/**
 * Guided tutorial (~1 minute): every step is cleared by DOING the action, never by a "Next" button.
 * It is never started automatically: only from the "Tutorial" button in the main menu.
 */

export type TutorialStepId =
  | 'move'
  | 'jump'
  | 'shoot'
  | 'types'
  | 'roster'
  | 'arsenal'
  | 'grenade'
  | 'finisher';

export interface TutorialStepDef {
  id: TutorialStepId;
  /** Short line shown with a mouse/keyboard. */
  hintPc: string;
  /** Short line shown on touch devices. */
  hintTouch: string;
  /** Key chips shown next to the PC hint. */
  keys?: string[];
  /** Weapons the player gets (infinite) when the step starts, and which one is selected. */
  loadout?: { weapons: WeaponId[]; select: WeaponId };
  /** Drops the training dummy's shield so it can finally be KO'd. */
  dropShield?: boolean;
  /** Info-only beats advance by themselves after this many ms. */
  autoAdvanceMs?: number;
  /** Highlighted text for info beats. */
  emphasis?: boolean;
  /** Shows the player's Poké-Worm collection (types & roles) under the hint. */
  showRoster?: boolean;
}

export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    id: 'move',
    hintPc: 'Camina hacia el rival',
    hintTouch: 'Camina con las flechas hacia el rival',
    keys: ['A', 'D'],
    loadout: { weapons: ['flamethrower'], select: 'flamethrower' },
  },
  {
    id: 'jump',
    hintPc: 'Ahora salta',
    hintTouch: 'Ahora pulsa Saltar (dos toques rápidos = mortal hacia atrás)',
    keys: ['Enter'],
  },
  {
    id: 'shoot',
    hintPc: 'Apunta y mantén para cargar. ¡Suelta para disparar!',
    hintTouch: 'Apunta con ↑↓ y mantén FUEGO. ¡Suelta para disparar!',
    keys: ['W', 'S', 'Espacio'],
  },
  {
    id: 'types',
    hintPc: '¡Fuego vence a Planta! Los tipos multiplican el daño',
    hintTouch: '¡Fuego vence a Planta! Los tipos multiplican el daño',
    autoAdvanceMs: 3200,
    emphasis: true,
  },
  {
    id: 'roster',
    hintPc: 'Tus Poké-Worms: cada uno tiene un tipo y un rol distinto',
    hintTouch: 'Tus Poké-Worms: cada uno tiene un tipo y un rol distinto',
    autoAdvanceMs: 6500,
    emphasis: true,
    showRoster: true,
  },
  {
    id: 'arsenal',
    hintPc: 'Abre el arsenal (o clic derecho) y elige Bomba Germen',
    hintTouch: 'Toca tu arma (o «Coger otra arma») y elige Bomba Germen',
    keys: ['Tab'],
    loadout: { weapons: ['flamethrower', 'seed_bomb'], select: 'flamethrower' },
  },
  {
    id: 'grenade',
    hintPc: 'Lánzala cerca del rival. Rebota antes de explotar',
    hintTouch: 'Lánzala cerca del rival. Rebota antes de explotar',
    keys: ['Espacio'],
  },
  {
    id: 'finisher',
    hintPc: '¡Súper Pokéball desbloqueada! Remátalo',
    hintTouch: '¡Súper Pokéball desbloqueada! Remátalo',
    keys: ['Espacio'],
    loadout: { weapons: ['super_pokeball'], select: 'super_pokeball' },
    dropShield: true,
    emphasis: true,
  },
];

/** Distance the worm has to walk to clear the "move" step. */
export const TUTORIAL_MOVE_DISTANCE = 36;
/** How close to the dummy a grenade has to explode to count. */
export const TUTORIAL_GRENADE_RADIUS = 220;

export interface TutorialProgressContext {
  /** Engine event being evaluated, if any (polled checks pass none). */
  event?: EngineEvent;
  /** How far the player's worm has walked since the step started. */
  movedPx: number;
  selectedWeapon: WeaponId | null;
  dummyId: string | null;
  dummyX: number;
  dummyY: number;
  /** Milliseconds since the step started. */
  elapsedMs: number;
}

export function isTutorialStepComplete(step: TutorialStepDef, ctx: TutorialProgressContext): boolean {
  const ev = ctx.event;
  switch (step.id) {
    case 'move':
      return ctx.movedPx >= TUTORIAL_MOVE_DISTANCE;
    case 'jump':
      return ev?.type === 'jump';
    case 'shoot':
      return ev?.type === 'damage' && ev.wormId !== undefined && ev.wormId === ctx.dummyId;
    case 'types':
    case 'roster':
      return ctx.elapsedMs >= (step.autoAdvanceMs ?? 0);
    case 'arsenal':
      return ctx.selectedWeapon === 'seed_bomb';
    case 'grenade':
      if (ev?.type === 'damage' && ev.wormId !== undefined && ev.wormId === ctx.dummyId) return true;
      return (
        ev?.type === 'explosion' &&
        ev.x !== undefined &&
        ev.y !== undefined &&
        Math.hypot(ev.x - ctx.dummyX, ev.y - ctx.dummyY) <= TUTORIAL_GRENADE_RADIUS
      );
    case 'finisher':
      return ev?.type === 'victory';
  }
}

/** Grass-type training dummies (the lesson is "Fire beats Grass", so the dummy must be Grass). */
const GRASS_DUMMIES: readonly PokemonSkinId[] = POKEMON_SKINS.filter((s) => s.type === 'grass').map((s) => s.id);

/**
 * Picks the tutorial cast from the player's own collection: their most played unlocked
 * Poké-Worm (or a random unlocked one) against an unlocked Grass-type dummy when possible.
 */
export function pickTutorialCast(
  unlocked: ReadonlySet<PokemonSkinId>,
  mastery: Record<string, { matches: number }> = {},
  random: () => number = Math.random,
): { playerSkinId: PokemonSkinId; dummySkinId: PokemonSkinId } {
  const owned = POKEMON_SKINS.map((s) => s.id).filter((id) => unlocked.has(id));
  const pool = owned.length > 0 ? owned : (['charizorm'] as PokemonSkinId[]);
  const favorite = [...pool]
    .filter((id) => (mastery[id]?.matches ?? 0) > 0)
    .sort((a, b) => (mastery[b]?.matches ?? 0) - (mastery[a]?.matches ?? 0))[0];
  const playerSkinId = favorite ?? pool[Math.floor(random() * pool.length)] ?? 'charizorm';
  const dummyPool = GRASS_DUMMIES.filter((id) => id !== playerSkinId);
  const ownedDummies = dummyPool.filter((id) => unlocked.has(id));
  const dummies = ownedDummies.length > 0 ? ownedDummies : dummyPool;
  const dummySkinId = dummies[Math.floor(random() * dummies.length)] ?? 'venuworm';
  return { playerSkinId, dummySkinId };
}

export function createTutorialConfig(cast?: { playerSkinId: PokemonSkinId; dummySkinId: PokemonSkinId }): MatchConfig {
  const playerSkin = getSkinById(cast?.playerSkinId ?? 'charizorm');
  const dummySkin = getSkinById(cast?.dummySkinId ?? 'venuworm');
  return {
    teams: [
      {
        id: 'team_1',
        name: 'Tú',
        color: '#EF4444',
        controller: 'human',
        members: [{ name: playerSkin.name, skinId: playerSkin.id, heldItem: 'none' }],
      },
      {
        id: 'team_2',
        name: 'Muñeco de práctica',
        color: '#3B82F6',
        controller: 'ai_novice',
        members: [{ name: dummySkin.name, skinId: dummySkin.id, heldItem: 'none' }],
      },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: 424242,
    turnTime: 999,
    suddenDeathTurn: 0,
    crateFrequency: 0,
    scheme: 'super_rain',
    legendaryEventEnabled: false,
    weatherEnabled: false,
    tutorial: true,
  };
}

const TUTORIAL_DONE_KEY = 'pokeworms_tutorial_done_v1';

export function hasCompletedTutorial(): boolean {
  try {
    return globalThis.localStorage?.getItem(TUTORIAL_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTutorialCompleted(): void {
  try {
    globalThis.localStorage?.setItem(TUTORIAL_DONE_KEY, '1');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
