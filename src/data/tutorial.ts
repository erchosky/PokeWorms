import { EngineEvent, MatchConfig } from '../engine/types';
import { getSkinById, POKEMON_SKINS, PokemonSkinId } from './pokemonSkins';
import { formatKeyCode, KeyAction, KeyBindings } from '../engine/InputManager';
import { quickSlotKey, WeaponId } from './weapons';

/**
 * Guided tutorial (~1 minute): every step is cleared by DOING the action, never by a "Next" button.
 * It is never started automatically: only from the "Tutorial" button in the main menu.
 */

export type TutorialStepId =
  | 'move'
  | 'jump'
  | 'shoot'
  | 'types'
  | 'quickswap'
  | 'arsenal'
  | 'grenade'
  | 'thunder'
  | 'finisher';

/**
 * A key chip shown next to the PC hint. Actions and weapon slots are resolved against the
 * player's own key bindings and favorites, so the tutorial never shows a key that doesn't work.
 */
export type TutorialKey = { action: KeyAction } | { weaponSlot: WeaponId } | { label: string };

export interface TutorialStepDef {
  id: TutorialStepId;
  /** Short line shown with a mouse/keyboard. */
  hintPc: string;
  /** Short line shown on touch devices. */
  hintTouch: string;
  /** Short line shown while a gamepad is connected (falls back to the PC line, without key chips). */
  hintPad?: string;
  /** Key chips shown next to the PC hint. */
  keys?: TutorialKey[];
  /** Weapons the player gets (infinite) when the step starts, and which one is selected. */
  loadout?: { weapons: WeaponId[]; select: WeaponId };
  /** Drops the training dummy's shield so it can finally be KO'd. */
  dropShield?: boolean;
  /** Info-only beats advance by themselves after this many ms. */
  autoAdvanceMs?: number;
  /** Highlighted text for info beats. */
  emphasis?: boolean;
  /** Hides the "×1.75 SÚPER / ×0.6 POCO" badges over the dummy (steps that aren't about types). */
  hideMatchup?: boolean;
}

export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    id: 'move',
    hintPc: 'Camina hacia el rival',
    hintTouch: 'Camina con las flechas hacia el rival',
    hintPad: 'Camina hacia el rival con el stick izquierdo',
    keys: [{ action: 'moveLeft' }, { action: 'moveRight' }],
    loadout: { weapons: ['flamethrower'], select: 'flamethrower' },
  },
  {
    id: 'jump',
    hintPc: 'Ahora salta',
    hintTouch: 'Ahora pulsa Saltar (dos toques rápidos = mortal hacia atrás)',
    hintPad: 'Ahora salta con B',
    keys: [{ action: 'jumpForward' }],
  },
  {
    id: 'shoot',
    hintPc: 'Apunta y mantén para cargar. ¡Suelta para disparar!',
    hintTouch: 'Apunta con ↑↓ y mantén FUEGO. ¡Suelta para disparar!',
    hintPad: 'Apunta con el stick y mantén A (o RT). ¡Suelta para disparar!',
    keys: [{ action: 'aimUp' }, { action: 'aimDown' }, { action: 'fire' }],
  },
  {
    id: 'types',
    hintPc: '¡Fuego vence a Planta! Los tipos multiplican el daño',
    hintTouch: '¡Fuego vence a Planta! Los tipos multiplican el daño',
    autoAdvanceMs: 3200,
    emphasis: true,
  },
  {
    id: 'quickswap',
    // Keyboard only (see getTutorialSteps): on touch / pad switching opens the arsenal, the next step
    hintPc: 'El Agua apenas daña a Planta. Cambia rápido al Lanzallamas',
    hintTouch: 'El Agua apenas daña a Planta. Cambia rápido al Lanzallamas',
    keys: [{ weaponSlot: 'flamethrower' }],
    loadout: { weapons: ['flamethrower', 'hydro_pump'], select: 'hydro_pump' },
  },
  {
    id: 'arsenal',
    hintPc: 'Abre el arsenal (o clic derecho) y elige Bomba Germen',
    hintTouch: 'Toca «Coger otra arma» y elige Bomba Germen',
    hintPad: 'Pulsa Y para abrir el arsenal y elige Bomba Germen',
    keys: [{ action: 'arsenal' }],
    loadout: { weapons: ['flamethrower', 'seed_bomb'], select: 'flamethrower' },
  },
  {
    id: 'grenade',
    hintPc: 'Lánzala cerca del rival. Rebota antes de explotar',
    hintTouch: 'Lánzala cerca del rival. Rebota antes de explotar (⏱ = mecha)',
    hintPad: 'Lánzala con A cerca del rival. Rebota antes de explotar',
    keys: [{ action: 'fire' }, { label: '1-5 mecha' }],
    // Seed Bomb is Grass vs a Grass dummy ("×0.6 POCO"): not what this step is about
    hideMatchup: true,
  },
  {
    id: 'thunder',
    hintPc: 'Trueno cae del cielo: haz clic justo encima del rival',
    hintTouch: 'Trueno: toca el mapa justo encima del rival (sin pulsar FUEGO)',
    hintPad: 'Trueno: mueve la mira con el stick sobre el rival y pulsa A',
    keys: [{ label: 'Clic' }],
    loadout: { weapons: ['thunder'], select: 'thunder' },
    // Electric vs Grass reads "×0.6 POCO": true, but confusing right after the types lesson
    hideMatchup: true,
  },
  {
    id: 'finisher',
    hintPc: '¡Súper Pokéball desbloqueada! Remátalo',
    hintTouch: '¡Súper Pokéball desbloqueada! Remátalo',
    hintPad: '¡Súper Pokéball desbloqueada! Remátalo con A',
    keys: [{ action: 'fire' }],
    loadout: { weapons: ['super_pokeball'], select: 'super_pokeball' },
    dropShield: true,
    emphasis: true,
  },
];

export interface TutorialDeviceContext {
  touch: boolean;
  pad: boolean;
  /** 1-9 quick-select digit of the Flamethrower for this player (null = none). */
  flamethrowerSlotKey: number | null;
}

/**
 * The steps for this player's device. "Quick swap" only makes sense with a keyboard and a 1-9 digit
 * for the Flamethrower: on touch and pad, switching weapon opens the arsenal, which the next step
 * already teaches, and without a digit there would be no key to show.
 */
export function getTutorialSteps(device: TutorialDeviceContext): readonly TutorialStepDef[] {
  return TUTORIAL_STEPS.filter(
    (s) => s.id !== 'quickswap' || (!device.touch && !device.pad && device.flamethrowerSlotKey !== null),
  );
}

/**
 * Where the player stands after the step list changed mid-tutorial (a pad was plugged in, the window
 * became narrow...): the same step if it's still in `next`, else the step that now takes its place.
 */
export function remapTutorialStep(
  prev: readonly TutorialStepDef[],
  next: readonly TutorialStepDef[],
  index: number,
): { index: number; removed: boolean } {
  const id = prev[index]?.id;
  const kept = next.findIndex((s) => s.id === id);
  if (kept >= 0) return { index: kept, removed: false };
  const order = (sid: TutorialStepId) => TUTORIAL_STEPS.findIndex((s) => s.id === sid);
  const pos = id ? order(id) : Infinity;
  const replacement = next.filter((s) => order(s.id) < pos).length;
  return { index: Math.min(replacement, Math.max(0, next.length - 1)), removed: true };
}

/**
 * Text of a key chip for this player: their own binding for an action, or the 1-9 quick-select
 * digit of a weapon (null when that weapon has no digit, so no misleading chip is shown).
 */
export function resolveTutorialKey(
  key: TutorialKey,
  bindings: KeyBindings,
  favorites: readonly WeaponId[],
): string | null {
  if ('label' in key) return key.label;
  if ('action' in key) return formatKeyCode(bindings[key.action]);
  const digit = quickSlotKey(key.weaponSlot, favorites);
  return digit === null ? null : String(digit);
}

/** Distance the worm has to walk to clear the "move" step. */
export const TUTORIAL_MOVE_DISTANCE = 36;
/** How close to the dummy a grenade (or lightning) has to land to count. */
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
      return ctx.elapsedMs >= (step.autoAdvanceMs ?? 0);
    case 'quickswap':
      return ctx.selectedWeapon === 'flamethrower';
    case 'arsenal':
      return ctx.selectedWeapon === 'seed_bomb';
    case 'grenade':
    case 'thunder':
      if (ev?.type === 'damage' && ev.wormId !== undefined && ev.wormId === ctx.dummyId) return true;
      return (
        (ev?.type === 'explosion' || (step.id === 'thunder' && ev?.type === 'lightning_strike')) &&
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

/** One training dummy per lesson type: Grass (weak to Fire), Fire (weak to Water), Water (weak to Grass/Electric). */
export const PRACTICE_DUMMY_TYPES = ['grass', 'fire', 'water'] as const;

/**
 * Free practice: the tutorial island with every weapon (infinite), no timer and three dummies
 * of different types that heal every turn, so players can test weapons and type matchups freely.
 */
export function createPracticeConfig(playerSkinId?: PokemonSkinId): MatchConfig {
  const base = createTutorialConfig(playerSkinId ? { playerSkinId, dummySkinId: 'venuworm' } : undefined);
  const player = base.teams[0].members[0];
  const dummies = PRACTICE_DUMMY_TYPES.map(
    (type) => POKEMON_SKINS.find((sk) => sk.type === type && sk.id !== player.skinId) ?? POKEMON_SKINS[0],
  );
  return {
    ...base,
    practice: true,
    teams: [
      base.teams[0],
      {
        ...base.teams[1],
        name: 'Muñecos de práctica',
        members: dummies.map((sk) => ({ name: sk.name, skinId: sk.id, heldItem: 'none' })),
      },
    ],
  };
}

export const PRACTICE_COUNTERS: Record<typeof PRACTICE_DUMMY_TYPES[number], WeaponId> = {
  grass: 'flamethrower', fire: 'hydro_pump', water: 'thunder',
};

const STAR_KEY = 'pokeworms_practice_best_v1';

export function bestPracticeStars() {
  try {
    const value = Number(globalThis.localStorage?.getItem(STAR_KEY));
    return Number.isInteger(value) && value > 0 && value <= PRACTICE_DUMMY_TYPES.length ? value : 0;
  } catch {
    return 0;
  }
}

export function recordPracticeStars(count: number) {
  try {
    if (count > bestPracticeStars()) globalThis.localStorage?.setItem(STAR_KEY, String(count));
  } catch {
    // Progress in the current run still works in private browsing.
  }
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
