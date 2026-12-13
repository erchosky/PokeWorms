import { memo, useState } from 'react';
import type { NarratorCueId } from '../audio/narratorCues';
import { GAMEMASTER_SKIN } from '../data/gamemasterLines';
import { getGloomwormPortraitUrl, type GloomwormMood } from '../renderer/AssetLoader';
import { WormPreviewCanvas } from './WormPreviewCanvas';

const CUE_MOODS: Record<NarratorCueId, GloomwormMood> = {
  battle_start: 'smug',
  victory: 'angry',
  defeat: 'laugh',
  draw: 'skeptical',
  your_turn: 'smug',
  enemy_turn: 'zoned',
  countdown: 'wired',
  time_up: 'sleeping',
  super_effective: 'tipsy',
  not_effective: 'skeptical',
  critical: 'shocked',
  combo: 'psychedelic',
  miss: 'cackle',
  near_miss: 'skeptical',
  first_blood: 'smug',
  double_ko: 'laugh',
  triple_ko: 'shocked',
  ko_streak: 'wired',
  comeback: 'angry',
  team_eliminated: 'laugh',
  last_worm: 'shocked',
  friendly_fire: 'cackle',
  drown: 'cackle',
  lava: 'laugh',
  low_health: 'shocked',
  crate: 'snack',
  capture: 'psychedelic',
  evolution: 'psychedelic',
  legendary: 'shocked',
  sudden_death: 'angry',
  weather_clear: 'chill',
  weather_rain: 'tired',
  weather_sun: 'chill',
  weather_hail: 'wired',
  weather_sand: 'dizzy',
  weather_fog: 'dizzy',
  weather_gale: 'wired',
  match_found: 'smug',
  all_ready: 'smug',
  achievement: 'laugh',
  level_up: 'psychedelic',
  new_creature: 'psychedelic',
  daily_done: 'tipsy',
  rank_up: 'smug',
  rank_down: 'tired',
};

/** Infers an expressive portrait from Spanish or English dialogue when no explicit cue applies. */
export function moodForText(text: string, fallback: GloomwormMood = 'smug'): GloomwormMood {
  const s = text.toLowerCase();
  if (/jaja|meo de risa|pringao|cuadro|burla|risas/.test(s)) return 'cackle';
  if (/cañas|birra|benidorm|copa|brind|hic|fiesta|chiringuito/.test(s)) return 'tipsy';
  if (/galleta|comer|hambre|picar|merienda|cenar|bocata/.test(s)) return 'snack';
  if (/duerm|siesta|sueño|bostez|aburr|zzz/.test(s)) return 'sleeping';
  if (/ibuprofeno|cansad|respir|lento|paciencia|finiquito|sindicato/.test(s)) return 'tired';
  if (/niebla|mareo|portal|oscur|confus|vueltas|humo/.test(s)) return 'dizzy';
  if (/combo|estrella|legend|brill|evol|puto amo|temporada/.test(s)) return 'psychedelic';
  if (/joder|hostión|hostia|cabr|maldit|revent|rabia|furia|vergüenza/.test(s)) return 'angry';
  if (/oh dios|espera|imposible|cuidado|trampa|teléfono|suena|¡tres!|¡guardi/.test(s)) return 'shocked';
  if (/tic, tac|corre|rápido|prisa|revancha|jefe|guardián|mortal|apuesta/.test(s)) return 'wired';
  if (/hamaca|calma|relaj|tranquil|sol|playa|aire limpio/.test(s)) return 'chill';
  if (/¿|seguro|raro|duda|licencia|precint|suspend/.test(s)) return 'skeptical';
  return fallback;
}

export function moodForNarratorCue(cue: NarratorCueId, customText?: string): GloomwormMood {
  const base = CUE_MOODS[cue] ?? 'smug';
  if (!customText) return base;
  return moodForText(customText, base);
}

interface GloomwormPortraitProps {
  mood?: GloomwormMood;
  size?: number;
  className?: string;
}

/**
 * Illustrated expressive portrait for Gloomworm (the Game Master & Story host).
 * Falls back to the live Canvas preview if a portrait file fails to load.
 */
export const GloomwormPortrait = memo(function GloomwormPortrait({
  mood = 'smug',
  size = 48,
  className = '',
}: GloomwormPortraitProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const src = getGloomwormPortraitUrl(mood);

  if (failedUrl === src) {
    return <WormPreviewCanvas skinId={GAMEMASTER_SKIN} size={size} className={className} />;
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      decoding="async"
      onError={() => setFailedUrl(src)}
      style={{
        width: `${size / 16}rem`,
        height: `${size / 16}rem`,
      }}
      className={`block object-contain select-none ${className}`}
    />
  );
});
