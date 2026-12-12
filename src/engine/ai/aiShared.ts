import { WeaponId } from '../../data/weapons';
import { InputState } from '../types';

export type AiPersonality = 'aggressive' | 'cautious' | 'water_pusher' | 'tactician';

export const AI_PERSONALITIES: readonly AiPersonality[] = [
  'aggressive',
  'cautious',
  'water_pusher',
  'tactician',
];

export function getAiPersonality(wormId: string): AiPersonality {
  let h = 0;
  for (let i = 0; i < wormId.length; i++) {
    h = (h * 31 + wormId.charCodeAt(i)) | 0;
  }
  return AI_PERSONALITIES[Math.abs(h) % AI_PERSONALITIES.length];
}

export interface AIPlan {
  weaponId: WeaponId;
  previewWeaponId?: WeaponId;
  personality?: AiPersonality;
  targetWormId: string;
  desiredFacing: 1 | -1;
  desiredAimAngle: number;
  desiredPower: number;
  targetClickPoint?: { x: number; y: number };
  airstrikeDir?: 1 | -1;
  grenadeFuse?: number;
  stage: 'walking' | 'planning' | 'thinking' | 'aiming' | 'charging' | 'done';
  stageTimer: number;
  pickupId?: string;
  walkDir: -1 | 0 | 1;
  retreatDir: -1 | 0 | 1;
}

export interface AIActionCommand {
  input: InputState;
  selectWeapon?: WeaponId;
  setGrenadeFuse?: number;
  setAirstrikeDir?: 1 | -1;
  clickMapAt?: { x: number; y: number };
}

export function emptyInput(): InputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    fireHeld: false,
    fireJustPressed: false,
    fireJustReleased: false,
    jumpForward: false,
    jumpBack: false,
  };
}

export interface SerializedAIState {
  plan: AIPlan | null;
  plannedForWormId: string | null;
  plannedTurn: number;
  clickFailedCount: number;
  /** teamId -> weapons this CPU team chose recently (newest first). */
  weaponHistory?: Record<string, WeaponId[]>;
}

/** How many of its own recent picks a CPU team remembers to keep its arsenal varied. */
export const WEAPON_MEMORY = 3;
