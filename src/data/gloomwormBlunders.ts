/**
 * Gloomworm's commentary on epic blunders in normal matches (story mode has its own script).
 * Same voice as the story: smug, petty, fond of the player underneath. `{name}` = the worm.
 */
export type BlunderKind =
  | 'self_ko_turn1'
  | 'self_ko'
  | 'hyper_beam_miss'
  | 'super_miss'
  | 'friendly_ko'
  | 'signature_wasted'
  | 'cpu_self_ko';

export const BLUNDER_LINES: Record<BlunderKind, readonly string[]> = {
  self_ko_turn1: [
    '¿Turno 1 y {name} ya se ha eliminado solo? Esto no lo hacía ni yo en mis peores resacas.',
    'Récord del programa: {name} fuera antes de que el público se siente. Aplausos… irónicos.',
    '{name} ha decidido que la partida era muy larga. Turno 1. Respeto la eficiencia.',
  ],
  self_ko: [
    '{name} se ha tumbado a sí mismo. El enemigo ni ha tenido que mojarse.',
    'Fuego amigo de uno mismo. {name}, eso tiene nombre y no es «estrategia».',
    'Ojo al replay: {name} contra {name}. Ganó {name}. Perdió {name}.',
  ],
  hyper_beam_miss: [
    '¡Un Hiperrayo al aire! Has calentado el clima del mapa entero, enhorabuena.',
    'Hiperrayo fallado. Yo lo cobro como espectáculo de luces, que algo hay que facturar.',
    '{name} ha disparado un Hiperrayo… a las nubes. Las nubes están bien, gracias por preguntar.',
  ],
  super_miss: [
    '¿Una Súper Arma y ni un rasguño? Te la descuento del sueldo.',
    'Tanto ruido y cero daño. Eso es un concierto, no un ataque.',
  ],
  friendly_ko: [
    '{name} ha mandado a casa a un compañero. En mi tablero eso se llama «reestructuración».',
    'Fuego amigo con KO incluido. Los de Recursos Humanos ya vienen de camino.',
  ],
  signature_wasted: [
    'Movimiento firma gastado y ni un HP de daño. Firmas como yo los contratos: sin leer.',
  ],
  cpu_self_ko: [
    'La CPU se ha eliminado sola. Hasta las máquinas tienen días malos. Lo pongo en bucle.',
    'Mirad eso: {name} se ha ido al agua sin ayuda. Gratis. Así da gusto.',
  ],
};

/** Big blunders always get a line; small ones only sometimes (keeps Gloomworm special). */
export const BLUNDER_CHANCE: Record<BlunderKind, number> = {
  self_ko_turn1: 1,
  self_ko: 0.6,
  hyper_beam_miss: 1,
  super_miss: 0.7,
  friendly_ko: 0.85,
  signature_wasted: 0.5,
  cpu_self_ko: 0.6,
};

export function pickBlunderLine(kind: BlunderKind, name: string, rng: () => number = Math.random): string {
  const lines = BLUNDER_LINES[kind];
  return lines[Math.floor(rng() * lines.length) % lines.length].replaceAll('{name}', name);
}
