/**
 * Team identity: color, name and engine id per lobby team slot.
 * A lobby team index maps 1:1 to the engine team id `team_<index + 1>` in every mode.
 */
import type { OnlineTeamIndex } from '../protocol';

export interface OnlineTeamStyle {
  /** Short color name, e.g. "Rojo". */
  label: string;
  color: string;
  /** Tailwind classes for lobby UI (static strings so the compiler keeps them). */
  dotClass: string;
  textClass: string;
  borderClass: string;
}

/** Index 0/1 keep the historical Red/Blue of the two-sided modes. */
export const ONLINE_TEAM_STYLES: readonly OnlineTeamStyle[] = [
  { label: 'Rojo', color: '#EF4444', dotClass: 'bg-rose-500', textClass: 'text-rose-400', borderClass: 'border-rose-500/70' },
  { label: 'Azul', color: '#3B82F6', dotClass: 'bg-sky-500', textClass: 'text-sky-400', borderClass: 'border-sky-500/70' },
  { label: 'Verde', color: '#22C55E', dotClass: 'bg-emerald-500', textClass: 'text-emerald-400', borderClass: 'border-emerald-500/70' },
  { label: 'Amarillo', color: '#FACC15', dotClass: 'bg-yellow-400', textClass: 'text-yellow-300', borderClass: 'border-yellow-400/70' },
  { label: 'Morado', color: '#A855F7', dotClass: 'bg-purple-500', textClass: 'text-purple-400', borderClass: 'border-purple-500/70' },
  { label: 'Naranja', color: '#F97316', dotClass: 'bg-orange-500', textClass: 'text-orange-400', borderClass: 'border-orange-500/70' },
  { label: 'Rosa', color: '#EC4899', dotClass: 'bg-pink-500', textClass: 'text-pink-400', borderClass: 'border-pink-500/70' },
  { label: 'Turquesa', color: '#14B8A6', dotClass: 'bg-teal-500', textClass: 'text-teal-300', borderClass: 'border-teal-500/70' },
  { label: 'Lima', color: '#84CC16', dotClass: 'bg-lime-500', textClass: 'text-lime-300', borderClass: 'border-lime-500/70' },
  { label: 'Índigo', color: '#818CF8', dotClass: 'bg-indigo-400', textClass: 'text-indigo-300', borderClass: 'border-indigo-400/70' },
];

export function onlineTeamStyle(teamIndex: number): OnlineTeamStyle {
  const i = Number.isInteger(teamIndex) && teamIndex >= 0 ? teamIndex : 0;
  return ONLINE_TEAM_STYLES[i % ONLINE_TEAM_STYLES.length];
}

export function onlineTeamColor(teamIndex: number): string {
  return onlineTeamStyle(teamIndex).color;
}

export function onlineTeamName(teamIndex: number): string {
  return `Equipo ${onlineTeamStyle(teamIndex).label}`;
}

export function onlineTeamId(teamIndex: number): string {
  return `team_${teamIndex + 1}`;
}

export function teamIndexFromId(teamId: string | null | undefined): OnlineTeamIndex | null {
  if (!teamId) return null;
  const m = /^team_(\d+)$/.exec(teamId);
  if (!m) return null;
  const idx = Number(m[1]) - 1;
  return idx >= 0 ? idx : null;
}
